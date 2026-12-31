// Command dlq-replay sends dead letter records back to the validated topic.
//
// It is meant to run after the cause is fixed, for example when a consumer too
// old to know an event type was upgraded. Without -apply it only reports.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/twmb/franz-go/pkg/kadm"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/packages/contracts"
	"github.com/caiothedev/aton/services/internal/platform"
	"github.com/caiothedev/aton/services/internal/telemetry"
)

const (
	group       = "dlq-replay"
	idleTimeout = 30 * time.Second
)

func main() {
	apply := flag.Bool("apply", false, "republish the recoverable records and mark all as reviewed")
	fromStart := flag.Bool("from-start", false, "include records already reviewed by an earlier -apply")
	flag.Parse()

	log, err := platform.NewLogger("dlq-replay")
	if err != nil {
		slog.Error("invalid configuration", "error", err)
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, log, *apply, *fromStart); err != nil {
		log.Error("replay failed", "error", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, log *slog.Logger, apply, fromStart bool) error {
	brokers, errBrokers := platform.RequiredEnv("KAFKA_BROKERS")
	tlsConfig, errTLS := platform.TLSConfig()
	if err := errors.Join(errBrokers, errTLS); err != nil {
		return err
	}
	schema, err := contracts.Compile(contracts.TelemetryEventV1)
	if err != nil {
		return fmt.Errorf("compile contract: %w", err)
	}
	connection := []kgo.Opt{
		kgo.SeedBrokers(strings.Split(brokers, ",")...),
		kgo.DialTLSConfig(tlsConfig),
	}
	client, err := kgo.NewClient(connection...)
	if err != nil {
		return err
	}
	defer client.Close()
	admin := kadm.NewClient(client)

	from, until, err := pending(ctx, admin, fromStart)
	if err != nil {
		return err
	}
	replayed, invalid := 0, 0
	if len(from) > 0 {
		consumer, err := kgo.NewClient(append(connection, kgo.ConsumePartitions(map[string]map[int32]kgo.Offset{
			telemetry.TopicDeadLetter: from,
		}))...)
		if err != nil {
			return err
		}
		defer consumer.Close()
		err = consume(ctx, consumer, until, func(records []*kgo.Record) error {
			recoverable := classify(log, schema, records)
			invalid += len(records) - len(recoverable)
			replayed += len(recoverable)
			if !apply || len(recoverable) == 0 {
				return nil
			}
			return client.ProduceSync(ctx, recoverable...).FirstErr()
		})
		if err != nil {
			return err
		}
	}
	if apply && len(until) > 0 {
		// Committed only after everything was republished. A crash before this
		// point repeats the replay, which consumers absorb as duplicates.
		offsets := kadm.Offsets{}
		for partition, end := range until {
			offsets.AddOffset(telemetry.TopicDeadLetter, partition, end, -1)
		}
		if err := admin.CommitAllOffsets(ctx, group, offsets); err != nil {
			return fmt.Errorf("mark as reviewed: %w", err)
		}
	}
	log.Info("replay finished", "applied", apply, "recoverable", replayed, "still_invalid", invalid)
	return nil
}

// pending returns, for each partition with records to review, where to start and
// where to stop. The end is fixed up front, so records that return to the dead
// letter topic during the replay do not make it endless.
func pending(ctx context.Context, admin *kadm.Client, fromStart bool) (map[int32]kgo.Offset, map[int32]int64, error) {
	starts, err := admin.ListStartOffsets(ctx, telemetry.TopicDeadLetter)
	if err = errors.Join(err, starts.Error()); err != nil {
		return nil, nil, err
	}
	ends, err := admin.ListEndOffsets(ctx, telemetry.TopicDeadLetter)
	if err = errors.Join(err, ends.Error()); err != nil {
		return nil, nil, err
	}
	reviewed, err := admin.FetchOffsets(ctx, group)
	if err != nil {
		return nil, nil, err
	}
	from, until := map[int32]kgo.Offset{}, map[int32]int64{}
	ends.Each(func(end kadm.ListedOffset) {
		start, _ := starts.Lookup(end.Topic, end.Partition)
		at := start.Offset
		if done, ok := reviewed.Lookup(end.Topic, end.Partition); ok && !fromStart {
			at = max(at, done.At)
		}
		if at < end.Offset {
			from[end.Partition] = kgo.NewOffset().At(at)
			until[end.Partition] = end.Offset
		}
	})
	return from, until, nil
}

// consume hands over every record before the given end offsets.
func consume(ctx context.Context, client *kgo.Client, until map[int32]int64, handle func([]*kgo.Record) error) error {
	open := map[int32]bool{}
	for partition := range until {
		open[partition] = true
	}
	for len(open) > 0 {
		pollCtx, cancel := context.WithTimeout(ctx, idleTimeout)
		fetches := client.PollFetches(pollCtx)
		cancel()
		if err := fetches.Err(); err != nil {
			return fmt.Errorf("read dead letter topic: %w", err)
		}
		var records []*kgo.Record
		fetches.EachRecord(func(record *kgo.Record) {
			end := until[record.Partition]
			if record.Offset < end {
				records = append(records, record)
			}
			if record.Offset >= end-1 {
				delete(open, record.Partition)
			}
		})
		if err := handle(records); err != nil {
			return err
		}
	}
	return nil
}

// classify logs each record and returns copies of the ones that now satisfy the
// contract, addressed to the validated topic. The others would only come back.
func classify(log *slog.Logger, schema *jsonschema.Schema, records []*kgo.Record) []*kgo.Record {
	var recoverable []*kgo.Record
	for _, record := range records {
		entry := log.With("partition", record.Partition, "offset", record.Offset, "original_error", header(record, "error"))
		event, err := telemetry.Decode[telemetry.Event](schema, record.Value)
		if err != nil {
			entry.Warn("still invalid", "error", err)
			continue
		}
		entry.Info("recoverable", "event_id", event.EventID, "correlation_id", event.CorrelationID)
		recoverable = append(recoverable, &kgo.Record{
			Topic: telemetry.TopicValidated,
			Key:   []byte(event.Key()),
			Value: record.Value,
			Headers: []kgo.RecordHeader{{
				Key:   "replayed_from",
				Value: []byte(telemetry.TopicDeadLetter + "/" + strconv.Itoa(int(record.Partition)) + "/" + strconv.FormatInt(record.Offset, 10)),
			}},
		})
	}
	return recoverable
}

func header(record *kgo.Record, key string) string {
	for _, h := range record.Headers {
		if h.Key == key {
			return string(h.Value)
		}
	}
	return ""
}
