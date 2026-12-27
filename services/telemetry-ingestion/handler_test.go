package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"os"
	"strings"
	"testing"
	"time"

	mqtt "github.com/eclipse/paho.mqtt.golang"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/packages/contracts"
	"github.com/caiothedev/aton/services/internal/telemetry"
)

const topic = "aton/v1/org_001/site_001/battery_001/telemetry"

var now = time.Date(2026, 12, 26, 14, 0, 1, 0, time.UTC)

type fakeMessage struct {
	mqtt.Message
	topic   string
	payload []byte
	acked   bool
}

func (m *fakeMessage) Topic() string   { return m.topic }
func (m *fakeMessage) Payload() []byte { return m.payload }
func (m *fakeMessage) Ack()            { m.acked = true }

// fakeProducer holds the promise so a test decides when delivery completes.
type fakeProducer struct {
	record  *kgo.Record
	promise func(*kgo.Record, error)
}

func (p *fakeProducer) Produce(_ context.Context, r *kgo.Record, promise func(*kgo.Record, error)) {
	p.record, p.promise = r, promise
}

func setup(t *testing.T) (*handler, *fakeProducer, *error) {
	t.Helper()
	schema, err := contracts.Compile(contracts.DeviceMessageV1)
	if err != nil {
		t.Fatal(err)
	}
	producer, failure := &fakeProducer{}, new(error)
	return &handler{
		schema:   schema,
		producer: producer,
		log:      slog.New(slog.NewTextHandler(io.Discard, nil)),
		now:      func() time.Time { return now },
		fail:     func(err error) { *failure = err },
	}, producer, failure
}

func example(t *testing.T, name string) string {
	t.Helper()
	raw, err := os.ReadFile("../../packages/contracts/examples/valid/" + name)
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestValidMessageIsNormalized(t *testing.T) {
	h, producer, _ := setup(t)
	body := strings.Replace(example(t, "device-message.battery.json"), "2026-12-26T14:00:00Z", "2026-12-26T11:00:00-03:00", 1)
	message := &fakeMessage{topic: topic, payload: []byte(body)}
	h.handle(nil, message)

	if producer.record.Topic != telemetry.TopicValidated || string(producer.record.Key) != "org_001/site_001/battery_001" {
		t.Fatalf("topic %q key %q", producer.record.Topic, producer.record.Key)
	}
	// What ingestion writes must satisfy the contract the processor reads.
	schema, err := contracts.Compile(contracts.TelemetryEventV1)
	if err != nil {
		t.Fatal(err)
	}
	event, err := telemetry.Decode[telemetry.Event](schema, producer.record.Value)
	if err != nil {
		t.Fatal(err)
	}
	if !event.OccurredAt.Equal(now.Add(-time.Second)) || !event.IngestedAt.Equal(now) || event.CorrelationID != "run-001" {
		t.Fatalf("unexpected event: %+v", event)
	}
}

func TestCorrelationDefaultsToEventID(t *testing.T) {
	h, _, _ := setup(t)
	event, err := h.normalize(topic, []byte(example(t, "device-message.minimal.json")), now)
	if err != nil || event.CorrelationID != event.EventID || event.Sequence != nil {
		t.Fatalf("event %+v, error %v", event, err)
	}
}

func TestAckOnlyAfterDelivery(t *testing.T) {
	h, producer, failure := setup(t)
	body := []byte(example(t, "device-message.battery.json"))

	delivered := &fakeMessage{topic: topic, payload: body}
	h.handle(nil, delivered)
	if delivered.acked {
		t.Fatal("acknowledged before delivery")
	}
	producer.promise(producer.record, nil)
	if !delivered.acked || *failure != nil {
		t.Fatalf("acked %v, failure %v", delivered.acked, *failure)
	}

	failed := &fakeMessage{topic: topic, payload: body}
	h.handle(nil, failed)
	producer.promise(producer.record, errors.New("record too large"))
	if failed.acked || *failure == nil {
		t.Fatalf("acked %v, failure %v", failed.acked, *failure)
	}
}

func TestRejections(t *testing.T) {
	valid := example(t, "device-message.battery.json")
	at := func(timestamp string) string { return strings.Replace(valid, "2026-12-26T14:00:00Z", timestamp, 1) }
	cases := map[string]struct{ topic, body, reason string }{
		"not json":       {topic, "{", reasonContract},
		"empty":          {topic, "", reasonContract},
		"trailing data":  {topic, valid + "{}", reasonContract},
		"out of range":   {topic, strings.Replace(valid, "78.5", "178.5", 1), reasonContract},
		"future clock":   {topic, at("2026-12-26T14:06:00Z"), reasonFuture},
		"ancient clock":  {topic, at("1970-01-01T00:00:00Z"), reasonTooOld},
		"short topic":    {"aton/v1/org_001/telemetry", valid, reasonTopic},
		"bad identifier": {"aton/v1/ORG 1/site_001/battery_001/telemetry", valid, reasonTopic},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			h, producer, _ := setup(t)
			message := &fakeMessage{topic: c.topic, payload: []byte(c.body)}
			h.handle(nil, message)
			var got telemetry.Rejection
			if err := json.Unmarshal(producer.record.Value, &got); err != nil {
				t.Fatal(err)
			}
			if producer.record.Topic != telemetry.TopicRejected || got.Reason != c.reason || string(got.Payload) != c.body {
				t.Fatalf("topic %q, rejection %+v", producer.record.Topic, got)
			}
			producer.promise(producer.record, nil)
			if !message.acked {
				t.Fatal("a rejected message must be acknowledged once recorded")
			}
		})
	}
}

func TestSmallClockSkewIsAccepted(t *testing.T) {
	h, _, _ := setup(t)
	body := strings.Replace(example(t, "device-message.battery.json"), "2026-12-26T14:00:00Z", "2026-12-26T14:04:00Z", 1)
	if _, err := h.normalize(topic, []byte(body), now); err != nil {
		t.Fatal(err)
	}
}
