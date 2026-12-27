// Package telemetry defines the telemetry messages and how they are validated.
package telemetry

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

// Streaming topics.
const (
	TopicValidated  = "telemetry.validated"
	TopicRejected   = "telemetry.rejected"
	TopicDeadLetter = "dead-letter.telemetry"
)

// Event types.
const (
	TypeBattery = "telemetry.battery.reading"
	TypeGrid    = "telemetry.grid.reading"
	TypeLoad    = "telemetry.load.reading"
	TypeSolar   = "telemetry.solar.reading"
)

var identifier = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,63}$`)

// DeviceMessage is what a device publishes over MQTT.
type DeviceMessage struct {
	EventID       string          `json:"event_id"`
	EventType     string          `json:"event_type"`
	SchemaVersion int             `json:"schema_version"`
	OccurredAt    time.Time       `json:"occurred_at"`
	Sequence      *int64          `json:"sequence,omitempty"`
	CorrelationID string          `json:"correlation_id,omitempty"`
	Payload       json.RawMessage `json:"payload"`
}

// Source records where an event entered the platform.
type Source struct {
	Protocol string `json:"protocol"`
	Topic    string `json:"topic"`
}

// Event is the normalized form published to TopicValidated.
type Event struct {
	EventID        string          `json:"event_id"`
	EventType      string          `json:"event_type"`
	SchemaVersion  int             `json:"schema_version"`
	OccurredAt     time.Time       `json:"occurred_at"`
	IngestedAt     time.Time       `json:"ingested_at"`
	OrganizationID string          `json:"organization_id"`
	SiteID         string          `json:"site_id"`
	AssetID        string          `json:"asset_id"`
	Sequence       *int64          `json:"sequence,omitempty"`
	CorrelationID  string          `json:"correlation_id"`
	Source         Source          `json:"source"`
	Payload        json.RawMessage `json:"payload"`
}

// Key is the partition key. It keeps the events of one asset in order.
func (e Event) Key() string {
	return e.OrganizationID + "/" + e.SiteID + "/" + e.AssetID
}

// Rejection is the message published to TopicRejected.
type Rejection struct {
	RejectedAt time.Time `json:"rejected_at"`
	Reason     string    `json:"reason"`
	Detail     string    `json:"detail"`
	Topic      string    `json:"topic"`
	Payload    []byte    `json:"payload_base64"`
}

// ParseTopic extracts the identity from aton/v1/{organization}/{site}/{asset}/telemetry.
func ParseTopic(topic string) (organization, site, asset string, err error) {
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

// Battery is the payload of TypeBattery. Power and current are positive while
// charging.
type Battery struct {
	SOCPercent   float64 `json:"soc_percent"`
	SOHPercent   float64 `json:"soh_percent"`
	VoltageV     float64 `json:"voltage_v"`
	CurrentA     float64 `json:"current_a"`
	TemperatureC float64 `json:"temperature_c"`
	PowerKW      float64 `json:"power_kw"`
}

// Grid is the payload of TypeGrid. Power is positive while importing.
type Grid struct {
	PowerKW                float64 `json:"power_kw"`
	EnergyImportedTotalKWh float64 `json:"energy_imported_total_kwh"`
	EnergyExportedTotalKWh float64 `json:"energy_exported_total_kwh"`
	VoltageV               float64 `json:"voltage_v"`
	FrequencyHz            float64 `json:"frequency_hz"`
}

// Load is the payload of TypeLoad.
type Load struct {
	PowerKW        float64 `json:"power_kw"`
	EnergyTotalKWh float64 `json:"energy_total_kwh"`
}

// Solar is the payload of TypeSolar.
type Solar struct {
	IrradianceWM2       float64 `json:"irradiance_w_m2"`
	AmbientTemperatureC float64 `json:"ambient_temperature_c"`
	ModuleTemperatureC  float64 `json:"module_temperature_c"`
	PowerKW             float64 `json:"power_kw"`
	EnergyTotalKWh      float64 `json:"energy_total_kwh"`
}

// Decode validates raw against schema and only then decodes it into T.
func Decode[T any](schema *jsonschema.Schema, raw []byte) (T, error) {
	var value T
	instance, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
	if err != nil {
		return value, fmt.Errorf("invalid JSON: %w", err)
	}
	if err := schema.Validate(instance); err != nil {
		return value, err
	}
	if err := json.Unmarshal(raw, &value); err != nil {
		return value, fmt.Errorf("decode: %w", err)
	}
	return value, nil
}
