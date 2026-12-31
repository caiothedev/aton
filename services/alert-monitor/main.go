// Command alert-monitor opens and resolves alerts from the current state of the
// assets. The database publishes each transition through the outbox.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/services/internal/platform"
	"github.com/caiothedev/aton/services/internal/telemetry"
)

const consumerGroup = "alert-monitor"

func main() {
	log, err := platform.NewLogger("alert-monitor")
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

	brokers, errBrokers := platform.RequiredEnv("KAFKA_BROKERS")
	databaseURL, errDatabase := platform.RequiredEnv("DATABASE_URL")
	interval, errInterval := duration("SCAN_INTERVAL", "5s")
	resolveAfter, errResolve := duration("RESOLVE_AFTER", "60s")
	tlsConfig, errTLS := platform.TLSConfig()
	if err := errors.Join(errBrokers, errDatabase, errInterval, errResolve, errTLS); err != nil {
		return err
	}

	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	stream, err := kgo.NewClient(
		kgo.SeedBrokers(strings.Split(brokers, ",")...),
		kgo.DialTLSConfig(tlsConfig),
		kgo.ClientID("alert-monitor"),
		kgo.ConsumerGroup(consumerGroup),
		kgo.ConsumeTopics(telemetry.TopicRejected),
		kgo.ConsumeResetOffset(kgo.NewOffset().AtStart()),
		kgo.DisableAutoCommit(),
	)
	if err != nil {
		return err
	}
	defer stream.Close()

	ready := func(ctx context.Context) error {
		return errors.Join(pool.Ping(ctx), stream.Ping(ctx))
	}
	if err := platform.Serve(ctx, platform.Env("HTTP_ADDR", ":8080"), log, ready); err != nil {
		return err
	}

	m := &monitor{pool: pool, log: log, resolveAfter: resolveAfter}
	log.Info("monitoring", "scan_interval", interval.String(), "resolve_after", resolveAfter.String())
	var loops sync.WaitGroup
	loops.Go(func() { m.watchRejections(ctx, stream) })
	loops.Go(func() { m.watchState(ctx, interval) })
	loops.Wait()
	log.Info("shutting down")
	return nil
}

func duration(name, fallback string) (time.Duration, error) {
	value, err := time.ParseDuration(platform.Env(name, fallback))
	if err == nil && value <= 0 {
		err = errors.New("must be positive")
	}
	if err != nil {
		return 0, fmt.Errorf("%s: %w", name, err)
	}
	return value, nil
}
