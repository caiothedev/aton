// Command telemetry-ingestion receives device messages over MQTT, validates and
// normalizes them, and publishes the result to Redpanda.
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

	mqtt "github.com/eclipse/paho.mqtt.golang"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/packages/contracts"
	"github.com/caiothedev/aton/services/internal/platform"
)

const subscription = "aton/v1/+/+/+/telemetry"

func main() {
	log, err := platform.NewLogger("telemetry-ingestion")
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

	mqttURL, errURL := platform.RequiredEnv("MQTT_URL")
	username, errUser := platform.RequiredEnv("MQTT_USERNAME")
	password, errPassword := platform.RequiredEnv("MQTT_PASSWORD")
	brokers, errBrokers := platform.RequiredEnv("KAFKA_BROKERS")
	tlsConfig, errTLS := platform.TLSConfig()
	if err := errors.Join(errURL, errUser, errPassword, errBrokers, errTLS); err != nil {
		return err
	}

	schema, err := contracts.Compile(contracts.DeviceMessageV1)
	if err != nil {
		return fmt.Errorf("compile contract: %w", err)
	}

	stream, err := kgo.NewClient(
		kgo.SeedBrokers(strings.Split(brokers, ",")...),
		kgo.DialTLSConfig(tlsConfig),
		kgo.ClientID("telemetry-ingestion"),
		kgo.ProducerLinger(5*time.Millisecond),
	)
	if err != nil {
		return err
	}
	defer stream.Close()

	failures := make(chan error, 1)
	h := &handler{
		schema:   schema,
		producer: stream,
		log:      log,
		now:      time.Now,
		fail: func(err error) {
			select {
			case failures <- err:
			default:
			}
		},
	}

	options := mqtt.NewClientOptions().
		AddBroker(mqttURL).
		// A fixed ID and a persistent session make the broker hold messages
		// while this service restarts.
		SetClientID(platform.Env("MQTT_CLIENT_ID", "telemetry-ingestion")).
		SetCleanSession(false).
		SetUsername(username).
		SetPassword(password).
		SetTLSConfig(tlsConfig).
		SetAutoAckDisabled(true).
		SetConnectRetry(true).
		SetConnectRetryInterval(2 * time.Second).
		SetMaxReconnectInterval(10 * time.Second).
		// Messages of a resumed session can arrive before the subscription is
		// confirmed, so every message goes through the default handler.
		SetDefaultPublishHandler(h.handle).
		SetConnectionLostHandler(func(_ mqtt.Client, err error) {
			log.Warn("mqtt connection lost", "error", err)
		}).
		SetOnConnectHandler(func(client mqtt.Client) {
			token := client.Subscribe(subscription, 1, nil)
			token.Wait()
			if err := token.Error(); err != nil {
				h.fail(fmt.Errorf("subscribe: %w", err))
				return
			}
			log.Info("subscribed", "topic", subscription)
		})
	device := mqtt.NewClient(options)

	ready := func(ctx context.Context) error {
		if !device.IsConnectionOpen() {
			return errors.New("mqtt disconnected")
		}
		return stream.Ping(ctx)
	}
	if err := platform.Serve(ctx, platform.Env("HTTP_ADDR", ":8080"), log, ready); err != nil {
		return err
	}
	device.Connect()

	var failure error
	select {
	case <-ctx.Done():
		log.Info("shutting down")
	case failure = <-failures:
	}

	// Flush while still connected so that delivered records are acknowledged.
	// Whatever is left unacknowledged is redelivered to the next process.
	flushCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := stream.Flush(flushCtx); err != nil {
		log.Warn("records left unflushed", "error", err)
	}
	device.Disconnect(250)
	return failure
}
