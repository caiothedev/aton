// Command outbox-relay publishes to Redpanda the messages that database
// transactions left in the outbox.
package main

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
	"github.com/twmb/franz-go/pkg/kgo"

	"github.com/caiothedev/aton/services/internal/platform"
)

const (
	maxBatch       = 500
	pollInterval   = 500 * time.Millisecond
	attemptTimeout = 10 * time.Second
	// Only one instance publishes at a time, which preserves the order.
	relayLock = 7_202
)

var (
	published = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_outbox_messages_published_total",
		Help: "Messages acknowledged by Redpanda and removed from the outbox.",
	})
	failures = promauto.NewCounter(prometheus.CounterOpts{
		Name: "aton_outbox_failures_total",
		Help: "Attempts that failed and will be repeated.",
	})
	oldest = promauto.NewGauge(prometheus.GaugeOpts{
		Name: "aton_outbox_oldest_message_age_seconds",
		Help: "Age of the oldest message waiting; zero when there is none.",
	})
)

func main() {
	log, err := platform.NewLogger("outbox-relay")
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
	tlsConfig, errTLS := platform.TLSConfig()
	if err := errors.Join(errBrokers, errDatabase, errTLS); err != nil {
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
		kgo.ClientID("outbox-relay"),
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

	log.Info("relaying")
	for {
		count, err := relay(ctx, pool, stream)
		if ctx.Err() != nil {
			log.Info("shutting down")
			return nil
		}
		if err != nil {
			failures.Inc()
			log.Warn("publication failed, retrying", "error", err)
		}
		published.Add(float64(count))
		if count == maxBatch {
			continue
		}
		select {
		case <-ctx.Done():
		case <-time.After(pollInterval):
		}
	}
}

// relay publishes the oldest messages and removes them. A crash between the two
// steps publishes them again, with the same event_id.
func relay(ctx context.Context, pool *pgxpool.Pool, stream *kgo.Client) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, attemptTimeout)
	defer cancel()
	count := 0
	err := pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		var locked bool
		if err := tx.QueryRow(ctx, "SELECT pg_try_advisory_xact_lock($1)", relayLock).Scan(&locked); err != nil || !locked {
			return err
		}
		rows, err := tx.Query(ctx, "SELECT id, topic, message_key, message::text, created_at FROM outbox ORDER BY id LIMIT $1", maxBatch)
		if err != nil {
			return err
		}
		var ids []int64
		var records []*kgo.Record
		var id int64
		var topic, partitionKey, message string
		var createdAt, first time.Time
		_, err = pgx.ForEachRow(rows, []any{&id, &topic, &partitionKey, &message, &createdAt}, func() error {
			if len(ids) == 0 {
				first = createdAt
			}
			ids = append(ids, id)
			records = append(records, &kgo.Record{Topic: topic, Key: []byte(partitionKey), Value: []byte(message)})
			return nil
		})
		if err != nil {
			return err
		}
		if len(ids) == 0 {
			oldest.Set(0)
			return nil
		}
		oldest.Set(time.Since(first).Seconds())
		if err := stream.ProduceSync(ctx, records...).FirstErr(); err != nil {
			return err
		}
		// By ID, not up to the last one: a slower transaction may have committed a
		// lower ID in the meantime.
		if _, err := tx.Exec(ctx, "DELETE FROM outbox WHERE id = ANY($1)", ids); err != nil {
			return err
		}
		count = len(ids)
		return nil
	})
	if err != nil {
		return 0, err
	}
	return count, nil
}
