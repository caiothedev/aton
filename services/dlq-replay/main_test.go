package main

import (
	"io"
	"log/slog"
	"os"
	"testing"

	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/packages/contracts"
	"github.com/caiothedev/aton/services/internal/telemetry"
)

func TestOnlyValidRecordsAreRecoverable(t *testing.T) {
	schema, err := contracts.Compile(contracts.TelemetryEventV1)
	if err != nil {
		t.Fatal(err)
	}
	valid, err := os.ReadFile("../../packages/contracts/examples/valid/telemetry-event.load.json")
	if err != nil {
		t.Fatal(err)
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	got := classify(log, schema, []*kgo.Record{
		{Offset: 7, Value: []byte("garbage")},
		{Offset: 8, Value: valid},
	})
	if len(got) != 1 {
		t.Fatalf("got %d recoverable records", len(got))
	}
	// The key is rebuilt so the event returns to its asset's partition.
	if got[0].Topic != telemetry.TopicValidated || string(got[0].Key) != "org_001/site_001/load_001" ||
		header(got[0], "replayed_from") != "dead-letter.telemetry/0/8" {
		t.Fatalf("unexpected record: %+v", got[0])
	}
}
