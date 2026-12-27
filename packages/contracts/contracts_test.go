package contracts

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

// Each example is named <schema>.<case>.json. These files are the compatibility
// suite: a schema change that breaks a valid example is a breaking change.
func TestExamples(t *testing.T) {
	schemas := map[string]*jsonschema.Schema{}
	for name, id := range map[string]string{"alert-event": AlertEventV1, "device-message": DeviceMessageV1, "telemetry-event": TelemetryEventV1} {
		schema, err := Compile(id)
		if err != nil {
			t.Fatal(err)
		}
		schemas[name] = schema
	}
	for _, kind := range []string{"valid", "invalid"} {
		paths, err := filepath.Glob(filepath.Join("examples", kind, "*.json"))
		if err != nil || len(paths) == 0 {
			t.Fatalf("no %s examples found: %v", kind, err)
		}
		for _, path := range paths {
			t.Run(kind+"/"+filepath.Base(path), func(t *testing.T) {
				prefix, _, _ := strings.Cut(filepath.Base(path), ".")
				schema := schemas[prefix]
				if schema == nil {
					t.Fatalf("unknown schema %q", prefix)
				}
				file, err := os.Open(path)
				if err != nil {
					t.Fatal(err)
				}
				defer file.Close()
				instance, err := jsonschema.UnmarshalJSON(file)
				if err != nil {
					t.Fatal(err)
				}
				if err := schema.Validate(instance); (err == nil) != (kind == "valid") {
					t.Fatalf("validation result: %v", err)
				}
			})
		}
	}
}
