package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"slices"
	"strconv"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/services/internal/telemetry"
)

var (
	persisted = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_processor_events_persisted_total",
		Help: "Events written to the database.",
	})
	duplicates = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_processor_events_duplicate_total",
		Help: "Events ignored because they were already stored.",
	})
	deadLettered = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_processor_events_dead_letter_total",
		Help: "Events sent to the dead letter topic.",
	})
	mismatched = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_processor_events_type_mismatch_total",
		Help: "Events refused because the asset is registered with another type.",
	})
	retries = promauto.NewCounterVec(prometheus.CounterOpts{
		Name: "aton_processor_retries_total",
		Help: "Failed attempts that were retried, by operation.",
	}, []string{"operation"})
	consumerLag = promauto.NewGauge(prometheus.GaugeOpts{
		Name: "aton_processor_consumer_lag",
		Help: "Records of the consumer group not committed yet, over all partitions.",
	})
	writeDuration = promauto.NewHistogram(prometheus.HistogramOpts{
		Name:    "aton_processor_batch_write_seconds",
		Help:    "Duration of each successful batch write.",
		Buckets: prometheus.ExponentialBuckets(0.001, 2, 14),
	})
	freshness = promauto.NewHistogram(prometheus.HistogramOpts{
		Name:    "aton_processor_ingested_to_persisted_seconds",
		Help:    "Time from ingestion to persistence.",
		Buckets: prometheus.ExponentialBuckets(0.005, 2, 16),
	})
)

type reading struct {
	event   telemetry.Event
	payload any // *telemetry.Battery, *telemetry.Grid, *telemetry.Load or *telemetry.Solar
	record  *kgo.Record
}

type store interface {
	insert(ctx context.Context, readings []reading) (inserted int, err error)
	// assetTypes returns the registered type by event key. Unknown assets are absent.
	assetTypes(ctx context.Context, readings []reading) (map[string]string, error)
}

// Which assets may send each type of reading.
var senders = map[string][]string{
	telemetry.TypeBattery: {"BATTERY_SYSTEM"},
	telemetry.TypeGrid:    {"GRID_CONNECTION", "SMART_METER"},
	telemetry.TypeLoad:    {"ENERGY_LOAD"},
	telemetry.TypeSolar:   {"SOLAR_ARRAY", "SOLAR_INVERTER"},
}

type processor struct {
	schema *jsonschema.Schema
	store  store
	// divert publishes to the topics of what was not stored.
	divert  func(ctx context.Context, record *kgo.Record) error
	log     *slog.Logger
	now     func() time.Time
	backoff func(attempt int) time.Duration
}

// process returns nil once every record is stored, rejected or in the dead letter
// topic. Only then may the caller commit the offsets.
func (p *processor) process(ctx context.Context, records []*kgo.Record) error {
	readings := make([]reading, 0, len(records))
	for _, record := range records {
		r, err := p.decode(record)
		if err != nil {
			if err := p.discard(ctx, record, err); err != nil {
				return err
			}
			continue
		}
		readings = append(readings, r)
	}
	readings, err := p.refuseMismatches(ctx, readings)
	if err != nil || len(readings) == 0 {
		return err
	}

	err = p.write(ctx, readings)
	if !isDataError(err) {
		return err
	}
	// The transaction was rolled back because of at least one bad record. Write
	// one by one to isolate it.
	for _, r := range readings {
		err := p.write(ctx, []reading{r})
		if isDataError(err) {
			err = p.discard(ctx, r.record, err)
		}
		if err != nil {
			return err
		}
	}
	return nil
}

// refuseMismatches rejects readings of a type the asset does not produce, as from a
// device registered with the wrong type, and returns the others. A reading of an
// unknown asset stays: the device could only connect because it was registered.
func (p *processor) refuseMismatches(ctx context.Context, readings []reading) ([]reading, error) {
	if len(readings) == 0 {
		return nil, nil
	}
	var types map[string]string
	err := p.retry(ctx, "asset_types", func() (err error) {
		types, err = p.store.assetTypes(ctx, readings)
		return err
	})
	if err != nil {
		return nil, err
	}
	accepted := make([]reading, 0, len(readings))
	for _, r := range readings {
		registered, known := types[r.event.Key()]
		if !known || slices.Contains(senders[r.event.EventType], registered) {
			accepted = append(accepted, r)
			continue
		}
		if err := p.reject(ctx, r, registered); err != nil {
			return nil, err
		}
	}
	return accepted, nil
}

// reject publishes the event as the ingestion does with an invalid message, which
// also makes the alert monitor warn about the asset.
func (p *processor) reject(ctx context.Context, r reading, registered string) error {
	value, err := json.Marshal(telemetry.Rejection{
		RejectedAt: p.now().UTC(),
		Reason:     "type_mismatch",
		Detail:     fmt.Sprintf("%s from an asset registered as %s", r.event.EventType, registered),
		Topic:      r.event.Source.Topic,
		Payload:    r.record.Value,
	})
	if err != nil {
		return err
	}
	rejection := &kgo.Record{Topic: telemetry.TopicRejected, Key: []byte(r.event.Source.Topic), Value: value}
	if err := p.retry(ctx, "reject", func() error { return p.divert(ctx, rejection) }); err != nil {
		return err
	}
	mismatched.Inc()
	p.log.Warn("event rejected", "reason", "type_mismatch",
		"event_id", r.event.EventID, "asset", r.event.Key(), "event_type", r.event.EventType, "registered_as", registered)
	return nil
}

func (p *processor) decode(record *kgo.Record) (reading, error) {
	event, err := telemetry.Decode[telemetry.Event](p.schema, record.Value)
	if err != nil {
		return reading{}, err
	}
	r := reading{event: event, record: record}
	switch event.EventType {
	case telemetry.TypeBattery:
		r.payload = new(telemetry.Battery)
	case telemetry.TypeGrid:
		r.payload = new(telemetry.Grid)
	case telemetry.TypeLoad:
		r.payload = new(telemetry.Load)
	case telemetry.TypeSolar:
		r.payload = new(telemetry.Solar)
	default:
		return reading{}, fmt.Errorf("unsupported event type %q", event.EventType)
	}
	if err := json.Unmarshal(event.Payload, r.payload); err != nil {
		return reading{}, err
	}
	return r, nil
}

// write stores the readings, retrying until it succeeds, ctx ends or the
// database refuses the data.
func (p *processor) write(ctx context.Context, readings []reading) error {
	var inserted int
	err := p.retry(ctx, "database_write", func() error {
		start := time.Now()
		var err error
		inserted, err = p.store.insert(ctx, readings)
		if err == nil {
			writeDuration.Observe(time.Since(start).Seconds())
		}
		return err
	})
	if err != nil {
		return err
	}
	persisted.Add(float64(inserted))
	duplicates.Add(float64(len(readings) - inserted))
	now := time.Now()
	for _, r := range readings {
		freshness.Observe(now.Sub(r.event.IngestedAt).Seconds())
		p.log.Debug("event processed",
			"event_id", r.event.EventID, "correlation_id", r.event.CorrelationID, "asset", r.event.Key())
	}
	return nil
}

func (p *processor) discard(ctx context.Context, record *kgo.Record, cause error) error {
	dead := &kgo.Record{
		Topic: telemetry.TopicDeadLetter,
		Key:   record.Key,
		Value: record.Value,
		Headers: []kgo.RecordHeader{
			{Key: "error", Value: []byte(cause.Error())},
			{Key: "original_topic", Value: []byte(record.Topic)},
			{Key: "original_partition", Value: []byte(strconv.Itoa(int(record.Partition)))},
			{Key: "original_offset", Value: []byte(strconv.FormatInt(record.Offset, 10))},
		},
	}
	err := p.retry(ctx, "dead_letter", func() error { return p.divert(ctx, dead) })
	if err != nil {
		return err
	}
	deadLettered.Inc()
	p.log.Error("event sent to dead letter",
		"topic", record.Topic, "partition", record.Partition, "offset", record.Offset, "error", cause)
	return nil
}

func (p *processor) retry(ctx context.Context, operation string, attempt func() error) error {
	for n := 0; ; n++ {
		err := attempt()
		if err == nil || isDataError(err) {
			return err
		}
		if ctx.Err() != nil {
			return ctx.Err()
		}
		wait := p.backoff(n)
		retries.WithLabelValues(operation).Inc()
		p.log.Warn("attempt failed, retrying", "operation", operation, "attempt", n+1, "wait", wait.String(), "error", err)
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(wait):
		}
	}
}

// exponentialBackoff doubles from 100 ms up to 10 s. Half of it is random, so
// that several consumers do not retry in step.
func exponentialBackoff(attempt int) time.Duration {
	ceiling := min(100*time.Millisecond<<min(attempt, 10), 10*time.Second)
	return ceiling/2 + rand.N(ceiling/2)
}
