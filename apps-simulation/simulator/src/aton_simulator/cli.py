"""Command line entry point."""

import argparse
import dataclasses
import json
import logging
import os
import sys
import time
from collections.abc import Callable, Iterable
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from aton_simulator.config import Scenario, load_scenario
from aton_simulator.message import Message
from aton_simulator.publisher import Fleet
from aton_simulator.simulation import run_id, simulate

log = logging.getLogger("simulator")

# Long enough to never end in practice.
ENDLESS_HOURS = 100 * 365 * 24.0


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        entry = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname,
            "msg": record.getMessage(),
            "service": "simulator",
            **getattr(record, "fields", {}),
        }
        if record.exc_info:
            entry["error"] = self.formatException(record.exc_info)
        return json.dumps(entry)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="aton-simulator", description=__doc__)
    parser.add_argument("--scenario", type=Path, default=Path("scenarios/sunny-day.json"))
    parser.add_argument("--seed", type=int, help="override the scenario seed")
    parser.add_argument("--hours", type=float, help="override the simulated duration")
    parser.add_argument(
        "--start",
        help='ISO 8601 with offset, or "now"; '
        "by default, the first day of the previous month or, with --live, the scenario start",
    )
    parser.add_argument("--organization", help="override the organization ID")
    parser.add_argument(
        "--speed",
        type=float,
        default=0,
        help="simulated seconds per real second; 1 is real time, 0 (default) is unthrottled",
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="send the recent history, then follow the clock until interrupted; "
        "running it again continues the same series",
    )
    parser.add_argument(
        "--history-hours",
        type=float,
        default=24,
        help="how far back --live starts sending; 24 by default",
    )
    parser.add_argument("--output", choices=["mqtt", "stdout"], default="mqtt")
    parser.add_argument(
        "--credentials-stdin",
        action="store_true",
        help="read a JSON object of MQTT username to password from stdin; required by mqtt output",
    )
    parser.add_argument(
        "--list-devices",
        action="store_true",
        help="print the MQTT usernames the scenario needs, as JSON, and exit",
    )
    return parser


def recent_start(timezone: str, now: datetime) -> datetime:
    """Local midnight of the first day of the previous month.

    The platform deletes readings older than a year, so a fixed date would expire. This
    one is always recent, stays the same for a whole month, so repeating a run is still
    a resend, and is too old to overlap the history that --live usually sends.
    """
    this_month = now.astimezone(ZoneInfo(timezone)).replace(
        day=1, hour=0, minute=0, second=0, microsecond=0
    )
    return (this_month - timedelta(days=1)).replace(day=1)


def apply_overrides(scenario: Scenario, args: argparse.Namespace) -> Scenario:
    changes: dict[str, object] = {}
    if args.seed is not None:
        changes["seed"] = args.seed
    if args.hours is not None:
        changes["duration_hours"] = args.hours
    if args.live:
        changes["duration_hours"] = ENDLESS_HOURS
    if args.organization is not None:
        changes["organization_id"] = args.organization
    if args.start == "now":
        changes["start"] = datetime.now(UTC).replace(microsecond=0)
    elif args.start is not None:
        changes["start"] = datetime.fromisoformat(args.start)
    elif not args.live:
        # --live keeps the scenario start: running it again must continue the same series.
        changes["start"] = recent_start(scenario.site.timezone, datetime.now(UTC))
    return dataclasses.replace(scenario, **changes)  # type: ignore[arg-type]


def paced(messages: Iterable[Message], speed: float) -> Iterable[Message]:
    """Delay each message so simulated time advances `speed` times real time."""
    first: datetime | None = None
    began = time.monotonic()
    for message in messages:
        first = first or message.send_at
        if speed > 0:
            due = (message.send_at - first).total_seconds() / speed
            time.sleep(max(0.0, due - (time.monotonic() - began)))
        yield message


def follow_clock(
    messages: Iterable[Message],
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
    sleep: Callable[[float], None] = time.sleep,
) -> Iterable[Message]:
    """Hold each message until its sending time. Past ones go out at once."""
    for message in messages:
        while (wait := (message.send_at - now()).total_seconds()) > 0:
            sleep(wait)
        yield message


def run(args: argparse.Namespace) -> int:
    scenario = apply_overrides(load_scenario(args.scenario), args)
    if args.list_devices:
        print(json.dumps(scenario.devices))
        return 0
    if args.live:
        since = datetime.now(UTC) - timedelta(hours=args.history_hours)
        log.info("live simulation", extra={"fields": {"history_since": since.isoformat()}})
        messages = follow_clock(simulate(scenario, since))
    else:
        messages = paced(simulate(scenario), args.speed)
    count = 0
    if args.output == "stdout":
        for message in messages:
            print(
                json.dumps({"topic": message.topic, "message": message.body}),
                flush=args.live or args.speed > 0,
            )
            count += 1
    else:
        provided = json.load(sys.stdin)
        fleet = Fleet(
            os.environ.get("MQTT_HOST", "127.0.0.1"),
            int(os.environ.get("MQTT_PORT", "8883")),
            # Missing credentials fail here, before anything is published.
            {device: provided[device] for device in scenario.devices},
            ca_file=os.environ.get("MQTT_CA_FILE"),
        )
        with closing(fleet):
            for message in messages:
                fleet.publish(message.device, message.topic, message.encode())
                count += 1
    log.info(
        "simulation finished",
        extra={
            "fields": {
                "scenario": scenario.name,
                "seed": scenario.seed,
                "correlation_id": str(run_id(scenario)),
                "messages": count,
            }
        },
    )
    return 0


def main() -> int:
    handler = logging.StreamHandler(sys.stderr)
    handler.setFormatter(JsonFormatter())
    logging.basicConfig(level=logging.INFO, handlers=[handler])
    parser = build_parser()
    args = parser.parse_args()
    if args.speed < 0:
        parser.error("--speed must not be negative")
    if args.live and (args.speed or args.hours is not None):
        parser.error("--live follows the clock; it does not take --speed or --hours")
    if args.live and args.start == "now":
        parser.error("--live needs a fixed start, otherwise each run is a new series")
    if args.history_hours < 0:
        parser.error("--history-hours must not be negative")
    if args.output == "mqtt" and args.start == "now" and not (args.live or 0 < args.speed <= 1):
        # The platform rejects readings from the future.
        parser.error("--start now needs --speed 1 or less; for a continuous site, use --live")
    if args.output == "mqtt" and not (args.credentials_stdin or args.list_devices):
        parser.error("mqtt output needs --credentials-stdin; use npm run simulate")
    try:
        return run(args)
    except KeyboardInterrupt:
        return 130
    except Exception:
        log.exception("simulation failed")
        return 1


if __name__ == "__main__":
    sys.exit(main())
