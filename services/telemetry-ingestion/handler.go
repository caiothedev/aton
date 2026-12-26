package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"regexp"
	"strings"
	"time"

	mqtt "github.com/eclipse/paho.mqtt.golang"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/services/internal/telemetry"
)

const (
	// A device clock may run slightly ahead of ours. Anything beyond this would
	// make future readings look like the current state.
	maxFutureSkew = 5 * time.Minute
	// Late data is accepted, but a timestamp this old is a broken clock. Each
	// distinct day also creates a database chunk, so the range must be bounded.
	maxAge = 5 * 365 * 24 * time.Hour
)

// Rejection reasons, used as a metric label and in the rejected message.
const (
	reasonTopic    = "invalid_topic"
	reasonContract = "contract_violation"
	reasonFuture   = "occurred_at_in_future"
	reasonTooOld   = "occurred_at_too_old"
)

var (
	received = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_ingestion_messages_received_total",
		Help: "MQTT messages received, including redeliveries.",
	})
	published = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_ingestion_events_published_total",
		Help: "Valid events acknowledged by Redpanda.",
	})
	rejected = promauto.NewCounterVec(prometheus.CounterOpts{
		Name: "aton_ingestion_messages_rejected_total",
		Help: "Messages diverted to the rejected topic, by reason.",
	}, []string{"reason"})
	latency = promauto.NewHistogram(prometheus.HistogramOpts{
		Name:    "aton_ingestion_latency_seconds",
		Help:    "Time from receiving a message to its acknowledgement by Redpanda.",
		Buckets: prometheus.ExponentialBuckets(0.001, 2, 14),
	})
)

var identifier = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,63}$`)

type producer interface {
	Produce(ctx context.Context, record *kgo.Record, promise func(*kgo.Record, error))
}

// rejection is the message published to telemetry.rejected.
type rejection struct {
	RejectedAt time.Time `json:"rejected_at"`
	Reason     string    `json:"reason"`
	Detail     string    `json:"detail"`
	Topic      string    `json:"topic"`
	Payload    []byte    `json:"payload_base64"`
}

type rejectError struct {
	reason string
	detail string
}

func (e *rejectError) Error() string { return e.reason + ": " + e.detail }

type handler struct {
	schema   *jsonschema.Schema
	producer producer
	log      *slog.Logger
	now      func() time.Time
	// fail reports an error the service cannot recover from by itself.
	fail func(error)
}

// handle validates one message and forwards it. The MQTT acknowledgement is
// sent only after Redpanda has the record, so a crash in between causes a
// redelivery instead of a loss.
func (h *handler) handle(_ mqtt.Client, message mqtt.Message) {
	start := h.now()
	received.Inc()

	event, err := h.normalize(message.Topic(), message.Payload(), start.UTC())
	if err != nil {
		h.reject(message, err, start)
		return
	}
	value, err := json.Marshal(event)
	if err != nil {
		h.reject(message, &rejectError{reasonContract, err.Error()}, start)
		return
	}
	record := &kgo.Record{Topic: telemetry.TopicValidated, Key: []byte(event.Key()), Value: value}
	h.produce(message, record, start, func() {
		published.Inc()
		h.log.Debug("event published",
			"event_id", event.EventID, "correlation_id", event.CorrelationID, "asset", event.Key())
	})
}

func (h *handler) normalize(topic string, payload []byte, now time.Time) (telemetry.Event, error) {
	organization, site, asset, err := parseTopic(topic)
	if err != nil {
		return telemetry.Event{}, &rejectError{reasonTopic, err.Error()}
	}
	message, err := telemetry.Decode[telemetry.DeviceMessage](h.schema, payload)
	if err != nil {
		return telemetry.Event{}, &rejectError{reasonContract, err.Error()}
	}
	if message.OccurredAt.After(now.Add(maxFutureSkew)) {
		return telemetry.Event{}, &rejectError{reasonFuture, message.OccurredAt.Format(time.RFC3339)}
	}
	if message.OccurredAt.Before(now.Add(-maxAge)) {
		return telemetry.Event{}, &rejectError{reasonTooOld, message.OccurredAt.Format(time.RFC3339)}
	}
	correlationID := message.CorrelationID
	if correlationID == "" {
		correlationID = message.EventID
	}
	return telemetry.Event{
		EventID:        strings.ToLower(message.EventID),
		EventType:      message.EventType,
		SchemaVersion:  message.SchemaVersion,
		OccurredAt:     message.OccurredAt.UTC(),
		IngestedAt:     now,
		OrganizationID: organization,
		SiteID:         site,
		AssetID:        asset,
		Sequence:       message.Sequence,
		CorrelationID:  correlationID,
		Source:         telemetry.Source{Protocol: "mqtt", Topic: topic},
		Payload:        message.Payload,
	}, nil
}

func (h *handler) reject(message mqtt.Message, cause error, start time.Time) {
	reason := reasonContract
	detail := cause.Error()
	if known, ok := errors.AsType[*rejectError](cause); ok {
		reason, detail = known.reason, known.detail
	}
	value, err := json.Marshal(rejection{
		RejectedAt: start.UTC(),
		Reason:     reason,
		Detail:     detail,
		Topic:      message.Topic(),
		Payload:    message.Payload(),
	})
	if err != nil {
		h.fail(fmt.Errorf("encode rejection: %w", err))
		return
	}
	record := &kgo.Record{Topic: telemetry.TopicRejected, Key: []byte(message.Topic()), Value: value}
	h.produce(message, record, start, func() {
		rejected.WithLabelValues(reason).Inc()
		h.log.Warn("message rejected", "reason", reason, "mqtt_topic", message.Topic())
	})
}

func (h *handler) produce(message mqtt.Message, record *kgo.Record, start time.Time, done func()) {
	// Produce buffers and returns, which keeps the arrival order per key. The
	// client retries transient errors on its own, so an error here is final.
	h.producer.Produce(context.Background(), record, func(_ *kgo.Record, err error) {
		if err != nil {
			h.fail(fmt.Errorf("produce to %s: %w", record.Topic, err))
			return
		}
		latency.Observe(h.now().Sub(start).Seconds())
		done()
		message.Ack()
	})
}

// parseTopic extracts the identity from aton/v1/{organization}/{site}/{asset}/telemetry.
func parseTopic(topic string) (organization, site, asset string, err error) {
	parts := strings.Split(topic, "/")
	if len(parts) != 6 || parts[0] != "aton" || parts[1] != "v1" || parts[5] != "telemetry" {
		return "", "", "", errors.New("expected aton/v1/{organization}/{site}/{asset}/telemetry")
	}
	for _, part := range parts[2:5] {
		if !identifier.MatchString(part) {
			return "", "", "", errors.New("identifiers must match " + identifier.String())
		}
	}
	return parts[2], parts[3], parts[4], nil
}
