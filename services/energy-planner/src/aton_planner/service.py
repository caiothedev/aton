"""Process entry point: the planning loop, health checks, logs and metrics."""

import hmac
import json
import logging
import os
import signal
import sys
import threading
import time
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import psycopg
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Gauge, Histogram, generate_latest

from aton_planner import store
from aton_planner.plan import make_plan
from aton_planner.problems import UnplannableError

log = logging.getLogger("energy-planner")

CHECKS = Counter("aton_planner_checks_total", "Sites checked, by result.", ["result"])
DURATION = Histogram(
    "aton_planner_plan_duration_seconds",
    "Time to read a site, plan it and save the result.",
    buckets=(0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 25),
)
LAST_SCAN = Gauge(
    "aton_planner_last_scan_timestamp_seconds", "When every due site was last checked."
)

DATABASE_OPTIONS = "-c statement_timeout=10000 -c idle_in_transaction_session_timeout=30000"


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname,
            "msg": record.getMessage(),
            "service": "energy-planner",
            "environment": os.environ.get("ENVIRONMENT", "local"),
            **getattr(record, "fields", {}),
        }
        if record.exc_info:
            entry["error"] = self.formatException(record.exc_info)
        return json.dumps(entry)


def seconds(name: str, fallback: int) -> timedelta:
    try:
        value = float(os.environ.get(name) or fallback)
    except ValueError:
        value = 0
    if not value > 0:
        raise ValueError(f"{name} must be a positive number of seconds")
    return timedelta(seconds=value)


def connect(url: str, timeout: int = 5) -> store.Connection:
    return psycopg.connect(
        url,
        autocommit=True,
        connect_timeout=timeout,
        options=DATABASE_OPTIONS,
        application_name="aton-planner",
        # Notices a server that disappeared without closing the connection.
        keepalives_idle=10,
        keepalives_interval=5,
        keepalives_count=3,
    )


def check(
    connection: store.Connection, key: store.SiteKey, every: timedelta, retry: timedelta
) -> None:
    """Plan one site. Only database outages propagate."""
    fields: dict[str, object] = {"organization_id": key[0], "site_id": key[1]}
    now = datetime.now(UTC)
    try:
        with DURATION.time():
            try:
                plan = make_plan(store.load_site(connection, key, now), now)
            except UnplannableError as missing:
                store.save_problems(connection, key, missing.problems, retry)
                CHECKS.labels("unplannable").inc()
                log.debug("no plan", extra={"fields": {**fields, "problems": missing.problems}})
                return
            store.save_plan(connection, key, plan, every)
    except Exception:
        if connection.closed:
            raise
        # One broken site must not stop the others. What the page shows stays as it was.
        CHECKS.labels("failed").inc()
        log.exception("planning failed", extra={"fields": fields})
        store.postpone(connection, key, retry)
        return
    CHECKS.labels("planned").inc()
    saving = plan.costs["baseline"]["total"] - plan.costs["plan"]["total"]
    log.info("plan saved", extra={"fields": {**fields, "estimated_saving": round(saving, 4)}})


def run(
    url: str, scan: timedelta, every: timedelta, retry: timedelta, stop: threading.Event
) -> None:
    backoff = 1.0
    while not stop.is_set():
        try:
            with connect(url) as connection:
                while not stop.is_set():
                    for key in store.due_sites(connection):
                        if stop.is_set():
                            return
                        check(connection, key, every, retry)
                    LAST_SCAN.set(time.time())
                    backoff = 1.0
                    stop.wait(scan.total_seconds())
        except (psycopg.OperationalError, psycopg.InterfaceError) as error:
            log.warning("database unavailable", extra={"fields": {"error": str(error)}})
            stop.wait(backoff)
            backoff = min(backoff * 2, 30.0)


def operations_server(
    address: tuple[str, int], ready: Callable[[], None], token: str
) -> ThreadingHTTPServer:
    """/healthz, /readyz and, with the token, /metrics, as in the other services."""
    expected = f"Bearer {token}".encode()

    class Handler(BaseHTTPRequestHandler):
        timeout = 5

        def do_GET(self) -> None:
            status, body, kind = 200, b"", "text/plain"
            if self.path == "/metrics" and not hmac.compare_digest(
                self.headers.get("Authorization", "").encode(), expected
            ):
                status, body = 401, b"unauthorized\n"
            elif self.path == "/metrics":
                body, kind = generate_latest(), CONTENT_TYPE_LATEST
            elif self.path == "/readyz":
                try:
                    ready()
                except psycopg.Error as error:
                    log.warning("readiness check failed", extra={"fields": {"error": str(error)}})
                    status, body = 503, b"not ready\n"
            elif self.path != "/healthz":
                status = 404
            self.send_response(status)
            self.send_header("Content-Type", kind)
            if status == 401:
                self.send_header("WWW-Authenticate", "Bearer")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format: str, *args: object) -> None:
            pass

    server = ThreadingHTTPServer(address, Handler)
    server.daemon_threads = True
    return server


def main() -> int:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    level = (os.environ.get("LOG_LEVEL") or "info").upper()
    logging.basicConfig(level=level, handlers=[handler])
    # Health checks would fill the log at debug level.
    logging.getLogger("psycopg").setLevel(logging.WARNING)
    try:
        url = os.environ.get("DATABASE_URL")
        if not url:
            raise ValueError("environment variable DATABASE_URL is required")
        token = os.environ.get("METRICS_PASSWORD")
        if not token:
            raise ValueError("environment variable METRICS_PASSWORD is required")
        scan = seconds("SCAN_INTERVAL_SECONDS", 30)
        every = seconds("PLAN_INTERVAL_SECONDS", 3600)
        retry = seconds("RETRY_INTERVAL_SECONDS", 300)
    except ValueError as error:
        log.error("invalid configuration", extra={"fields": {"error": str(error)}})
        return 1

    def ready() -> None:
        with connect(url, timeout=2) as connection:
            connection.execute("SELECT 1")

    stop = threading.Event()
    for name in (signal.SIGINT, signal.SIGTERM):
        signal.signal(name, lambda *_: stop.set())
    server = operations_server(("", int(os.environ.get("PORT") or 8080)), ready, token)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    log.info("planning", extra={"fields": {"plan_interval_seconds": every.total_seconds()}})
    run(url, scan, every, retry, stop)
    log.info("shutting down")
    server.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())
