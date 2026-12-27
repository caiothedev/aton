package main

import (
	"encoding/json"
	"io"
	"log/slog"
	"testing"
	"time"

	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/services/internal/telemetry"
)

func TestLatestRejectionsIgnoresWhatHasNoAsset(t *testing.T) {
	base := time.Date(2026, 12, 27, 12, 0, 0, 0, time.UTC)
	record := func(topic, reason string, minute int) *kgo.Record {
		value, err := json.Marshal(telemetry.Rejection{
			RejectedAt: base.Add(time.Duration(minute) * time.Minute), Reason: reason, Topic: topic,
		})
		if err != nil {
			t.Fatal(err)
		}
		return &kgo.Record{Value: value}
	}
	m := &monitor{log: slog.New(slog.NewTextHandler(io.Discard, nil))}
	const topic = "aton/v1/org/site/battery/telemetry"
	got := m.latestRejections([]*kgo.Record{
		record(topic, "contract_violation", 1),
		record(topic, "occurred_at_too_old", 3),
		record(topic, "contract_violation", 2),
		record("aton/v1/other", "invalid_topic", 9),
		{Value: []byte("not json")},
	})
	want := assetRejection{"org", "site", "battery", base.Add(3 * time.Minute), "occurred_at_too_old"}
	if len(got) != 1 || got[topic] != want {
		t.Errorf("got %+v", got)
	}
}

func TestDurationRejectsWhatWouldNotWork(t *testing.T) {
	for value, valid := range map[string]bool{"": true, "2s": true, "0s": false, "-1s": false, "5": false} {
		t.Setenv("SCAN_INTERVAL", value)
		if _, err := duration("SCAN_INTERVAL", "5s"); (err == nil) != valid {
			t.Errorf("%q: %v", value, err)
		}
	}
}
