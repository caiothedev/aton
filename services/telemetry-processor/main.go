// Command telemetry-processor consumes validated events from Redpanda and
// stores each reading once in TimescaleDB.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/twmb/franz-go/pkg/kadm"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/packages/contracts"
	"github.com/caiothedev/aton/services/internal/platform"
	"github.com/caiothedev/aton/services/internal/telemetry"
)

const (
	consumerGroup = "telemetry-processor"
	maxBatch      = 500
	lagInterval   = 2 * time.Second
)

func main() {
	log, err := platform.NewLogger("telemetry-processor")
	if err != nil {
		slog.Error("invalid configuration", "error", err)
		os.Exit(1)
	}
	if err := run(log); err != nil {
		log.Error("service failed", "error", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	brokers, errBrokers := platform.RequiredEnv("KAFKA_BROKERS")
	databaseURL, errDatabase := platform.RequiredEnv("DATABASE_URL")
	tlsConfig, errTLS := platform.TLSConfig()
	if err := errors.Join(errBrokers, errDatabase, errTLS); err != nil {
		return err
	}

	schema, err := contracts.Compile(contracts.TelemetryEventV1)
	if err != nil {
		return fmt.Errorf("compile contract: %w", err)
	}
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	stream, err := kgo.NewClient(
		kgo.SeedBrokers(strings.Split(brokers, ",")...),
		kgo.DialTLSConfig(tlsConfig),
		kgo.ClientID("telemetry-processor"),
		kgo.ConsumerGroup(consumerGroup),
		kgo.ConsumeTopics(telemetry.TopicValidated),
		kgo.ConsumeResetOffset(kgo.NewOffset().AtStart()),
		// A killed process keeps its partitions until its session expires, so
		// this bounds how long consumption stops after a crash.
		kgo.SessionTimeout(10*time.Second),
		kgo.HeartbeatInterval(3*time.Second),
		// Offsets are committed by hand, after the batch is stored.
		kgo.DisableAutoCommit(),
	)
	if err != nil {
		return err
	}
	defer stream.Close()

	ready := func(ctx context.Context) error {
		return errors.Join(pool.Ping(ctx), stream.Ping(ctx))
	}
	if err := platform.Serve(ctx, platform.Env("HTTP_ADDR", ":8080"), log, ready); err != nil {
		return err
	}

	go watchLag(ctx, kadm.NewClient(stream), log)

	p := &processor{
		schema: schema,
		store:  &postgresStore{pool: pool},
		divert: func(ctx context.Context, record *kgo.Record) error {
			return stream.ProduceSync(ctx, record).FirstErr()
		},
		log:     log,
		now:     time.Now,
		backoff: exponentialBackoff,
	}
	log.Info("consuming", "topic", telemetry.TopicValidated)
	for {
		fetches := stream.PollRecords(ctx, maxBatch)
		if ctx.Err() != nil {
			log.Info("shutting down")
			return nil
		}
		fetches.EachError(func(topic string, partition int32, err error) {
			log.Error("fetch failed", "topic", topic, "partition", partition, "error", err)
		})
		records := fetches.Records()
		if len(records) == 0 {
			continue
		}
		if err := p.process(ctx, records); err != nil {
			if ctx.Err() != nil {
				log.Info("shutting down with an unfinished batch; it will be redelivered")
				return nil
			}
			return err
		}
		// A failed commit only causes a redelivery, which the primary key absorbs.
		commitCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		if err := stream.CommitRecords(commitCtx, records...); err != nil {
			log.Warn("offset commit failed", "error", err)
		}
		cancel()
	}
}

// watchLag asks the broker for the group lag. It runs apart from the consumer
// loop so that the metric keeps moving while a write is being retried.
func watchLag(ctx context.Context, admin *kadm.Client, log *slog.Logger) {
	ticker := time.NewTicker(lagInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		requestCtx, cancel := context.WithTimeout(ctx, lagInterval)
		groups, err := admin.Lag(requestCtx, consumerGroup)
		cancel()
		if err == nil {
			group := groups[consumerGroup]
			if err = group.Error(); err == nil {
				consumerLag.Set(float64(group.Lag.Total()))
			}
		}
		if err != nil && ctx.Err() == nil {
			log.Warn("consumer lag unavailable", "error", err)
		}
	}
}
