// Package contracts embeds the versioned JSON Schemas shared by every service.
package contracts

import (
	"bytes"
	"embed"
	"fmt"
	"io/fs"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

// Schema identifiers, matching the $id of each file in schemas/.
const (
	AlertEventV1     = "https://schemas.aton.dev/alert-event.v1.schema.json"
	DeviceMessageV1  = "https://schemas.aton.dev/device-message.v1.schema.json"
	TelemetryEventV1 = "https://schemas.aton.dev/telemetry-event.v1.schema.json"
)

//go:embed schemas/*.json
var files embed.FS

// Compile returns the schema with the given $id. All references resolve to
// embedded files; nothing is fetched from the network.
func Compile(id string) (*jsonschema.Schema, error) {
	compiler := jsonschema.NewCompiler()
	compiler.AssertFormat()
	names, err := fs.Glob(files, "schemas/*.json")
	if err != nil {
		return nil, err
	}
	for _, name := range names {
		raw, err := files.ReadFile(name)
		if err != nil {
			return nil, err
		}
		doc, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
		if err != nil {
			return nil, fmt.Errorf("parse %s: %w", name, err)
		}
		object, ok := doc.(map[string]any)
		if !ok {
			return nil, fmt.Errorf("%s is not a JSON object", name)
		}
		schemaID, ok := object["$id"].(string)
		if !ok {
			return nil, fmt.Errorf("%s has no $id", name)
		}
		if err := compiler.AddResource(schemaID, doc); err != nil {
			return nil, fmt.Errorf("add %s: %w", name, err)
		}
	}
	return compiler.Compile(id)
}
