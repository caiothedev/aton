package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/packages/contracts"
	"github.com/caiothedev/aton/services/internal/telemetry"
)

type fakeStore struct {
	fail   func(call int, readings []reading) error
	calls  int
	stored int
	types  map[string]string
}

func (s *fakeStore) assetTypes(context.Context, []reading) (map[string]string, error) {
	return s.types, nil
}

func (s *fakeStore) insert(_ context.Context, readings []reading) (int, error) {
	s.calls++
	if s.fail != nil {
		if err := s.fail(s.calls, readings); err != nil {
			return 0, err
		}
	}
	s.stored += len(readings)
	return len(readings), nil
}

func setup(t *testing.T, store store) (*processor, *[]*kgo.Record) {
	t.Helper()
	schema, err := contracts.Compile(contracts.TelemetryEventV1)
	if err != nil {
		t.Fatal(err)
	}
	dead := &[]*kgo.Record{}
	return &processor{
		schema: schema,
		store:  store,
		divert: func(_ context.Context, r *kgo.Record) error {
			*dead = append(*dead, r)
			return nil
		},
		now:     time.Now,
		log:     slog.New(slog.NewTextHandler(io.Discard, nil)),
		backoff: func(int) time.Duration { return 0 },
	}, dead
}

func validRecord(t *testing.T, offset int64) *kgo.Record {
	t.Helper()
	raw, err := os.ReadFile("../../packages/contracts/examples/valid/telemetry-event.battery.json")
	if err != nil {
		t.Fatal(err)
	}
	return &kgo.Record{Topic: telemetry.TopicValidated, Offset: offset, Value: raw}
}

// Every event type the contract accepts must be decodable, otherwise valid
// telemetry would end up in the dead letter topic.
func TestDecodesEveryValidExample(t *testing.T) {
	paths, err := filepath.Glob("../../packages/contracts/examples/valid/telemetry-event.*.json")
	if err != nil {
		t.Fatal(err)
	}
	p, _ := setup(t, &fakeStore{})
	types := map[string]bool{}
	for _, path := range paths {
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatal(err)
		}
		r, err := p.decode(&kgo.Record{Value: raw})
		if err != nil {
			t.Fatalf("%s: %v", path, err)
		}
		types[fmt.Sprintf("%T", r.payload)] = true
	}
	if len(types) != 4 {
		t.Fatalf("decoded payload types: %v", types)
	}
}

func TestInvalidRecordDoesNotBlockTheBatch(t *testing.T) {
	store := &fakeStore{}
	p, dead := setup(t, store)
	records := []*kgo.Record{validRecord(t, 0), {Offset: 1, Value: []byte("garbage")}, validRecord(t, 2)}
	if err := p.process(context.Background(), records); err != nil {
		t.Fatal(err)
	}
	if store.stored != 2 || len(*dead) != 1 || string((*dead)[0].Value) != "garbage" {
		t.Fatalf("stored %d, dead %d", store.stored, len(*dead))
	}
}

func TestReadingOfAnotherTypeIsRejected(t *testing.T) {
	raw := validRecord(t, 0)
	var event telemetry.Event
	if err := json.Unmarshal(raw.Value, &event); err != nil {
		t.Fatal(err)
	}
	for registered, stored := range map[string]int{"BATTERY_SYSTEM": 1, "SOLAR_ARRAY": 0, "": 1} {
		store := &fakeStore{types: map[string]string{event.Key(): registered}}
		if registered == "" {
			store.types = nil
		}
		p, diverted := setup(t, store)
		if err := p.process(context.Background(), []*kgo.Record{raw}); err != nil {
			t.Fatal(err)
		}
		if store.stored != stored || len(*diverted) != 1-stored {
			t.Fatalf("%q: stored %d, diverted %d", registered, store.stored, len(*diverted))
		}
		if stored == 1 {
			continue
		}
		var rejection telemetry.Rejection
		record := (*diverted)[0]
		if err := json.Unmarshal(record.Value, &rejection); err != nil {
			t.Fatal(err)
		}
		if record.Topic != telemetry.TopicRejected || rejection.Reason != "type_mismatch" ||
			rejection.Topic != event.Source.Topic {
			t.Fatalf("%s: %+v", record.Topic, rejection)
		}
	}
}

func TestTransientErrorIsRetried(t *testing.T) {
	store := &fakeStore{fail: func(call int, _ []reading) error {
		if call < 4 {
			return errors.New("connection refused")
		}
		return nil
	}}
	p, dead := setup(t, store)
	if err := p.process(context.Background(), []*kgo.Record{validRecord(t, 0)}); err != nil {
		t.Fatal(err)
	}
	if store.calls != 4 || store.stored != 1 || len(*dead) != 0 {
		t.Fatalf("calls %d, stored %d, dead %d", store.calls, store.stored, len(*dead))
	}
}

func TestDataErrorIsIsolated(t *testing.T) {
	store := &fakeStore{fail: func(_ int, readings []reading) error {
		for _, r := range readings {
			if r.record.Offset == 1 {
				return &pgconn.PgError{Code: "22003"}
			}
		}
		return nil
	}}
	p, dead := setup(t, store)
	records := []*kgo.Record{validRecord(t, 0), validRecord(t, 1), validRecord(t, 2)}
	if err := p.process(context.Background(), records); err != nil {
		t.Fatal(err)
	}
	if store.stored != 2 || len(*dead) != 1 {
		t.Fatalf("stored %d, dead %d", store.stored, len(*dead))
	}
}

func TestShutdownDuringOutageReturnsError(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	store := &fakeStore{fail: func(int, []reading) error {
		cancel()
		return errors.New("connection refused")
	}}
	p, dead := setup(t, store)
	// The error keeps the caller from committing offsets of unsaved events.
	if err := p.process(ctx, []*kgo.Record{validRecord(t, 0)}); !errors.Is(err, context.Canceled) {
		t.Fatalf("got %v", err)
	}
	if len(*dead) != 0 {
		t.Fatal("an outage must not dead-letter events")
	}
}

func TestLatestKeepsTheNewestReadingOfEachAsset(t *testing.T) {
	base := time.Date(2026, 1, 15, 12, 0, 0, 0, time.UTC)
	event := func(asset, id string, minute int) reading {
		return reading{event: telemetry.Event{
			AssetID: asset, EventID: id, EventType: telemetry.TypeBattery,
			OccurredAt: base.Add(time.Duration(minute) * time.Minute),
		}}
	}
	got := latest([]reading{
		event("b", "1", 5), event("a", "2", 9), event("a", "4", 10), event("a", "3", 10), event("a", "9", 1),
	})
	if len(got) != 2 || got[0].EventID != "4" || got[1].EventID != "1" {
		t.Errorf("got %+v", got)
	}
}

func TestBackoffIsBounded(t *testing.T) {
	for attempt := range 100 {
		if wait := exponentialBackoff(attempt); wait < 50*time.Millisecond || wait > 10*time.Second {
			t.Fatalf("attempt %d waits %s", attempt, wait)
		}
	}
}
