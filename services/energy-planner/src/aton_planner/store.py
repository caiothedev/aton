"""Everything the planner reads from and writes to the database."""

from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import psycopg
from psycopg.types.json import Jsonb

from aton_planner.forecast import HISTORY_DAYS
from aton_planner.plan import (
    MODEL_VERSION,
    Asset,
    BatteryState,
    Plan,
    SiteData,
    load_sources,
    solar_sources,
)
from aton_planner.problems import Problem
from aton_planner.tariff import Period, Tariff

Connection = psycopg.Connection[tuple[Any, ...]]
SiteKey = tuple[str, str]
"""Organization and site."""

UNDECIDED_DAYS = 30
"""How long a plan that nobody approved or cancelled is kept."""


def due_sites(connection: Connection) -> list[SiteKey]:
    """Sites never checked, or whose time has come, the most overdue first."""
    return connection.execute(
        """SELECT sites.organization_id, sites.id
        FROM sites LEFT JOIN planning_checks AS checks
            ON checks.organization_id = sites.organization_id AND checks.site_id = sites.id
        WHERE checks.next_check_at IS NULL OR checks.next_check_at <= now()
        ORDER BY checks.next_check_at NULLS FIRST"""
    ).fetchall()


def _hourly(
    connection: Connection, view: str, key: SiteKey, sources: Sequence[Asset], now: datetime
) -> dict[datetime, float]:
    """Total power of each hour in which every source has readings."""
    if not sources:
        return {}
    rows = connection.execute(
        f"""SELECT bucket, sum(power_avg_kw) FROM {view}
        WHERE organization_id = %s AND site_id = %s AND asset_id = ANY(%s)
            AND bucket >= %s AND bucket < %s
        GROUP BY bucket HAVING count(*) = %s""",
        (
            *key,
            [asset.id for asset in sources],
            now - timedelta(days=HISTORY_DAYS, hours=1),
            now,
            len(sources),
        ),
    ).fetchall()
    return dict(rows)


def load_site(connection: Connection, key: SiteKey, now: datetime) -> SiteData:
    with connection.transaction():
        site = connection.execute(
            "SELECT timezone FROM sites WHERE organization_id = %s AND id = %s", key
        ).fetchone()
        if site is None:
            raise LookupError("the site no longer exists")
        assets = [
            Asset(*row)
            for row in connection.execute(
                """SELECT id, type, stale_after_seconds, configuration FROM assets
                WHERE organization_id = %s AND site_id = %s ORDER BY id""",
                key,
            )
        ]
        tariffs = [
            Tariff(
                valid_from,
                currency,
                buy,
                sell,
                tuple(
                    Period(
                        frozenset(period["days"]),
                        period["start_time"],
                        period["end_time"],
                        period["import_price_per_kwh"],
                    )
                    for period in periods
                ),
            )
            for valid_from, currency, buy, sell, periods in connection.execute(
                """SELECT valid_from, currency, import_price_per_kwh::float8,
                    export_price_per_kwh::float8, periods
                FROM tariffs WHERE organization_id = %s AND site_id = %s""",
                key,
            )
        ]
        batteries = {
            asset_id: BatteryState(occurred_at, soc, soh)
            for asset_id, occurred_at, soc, soh in connection.execute(
                """SELECT asset_id, occurred_at, (measurements ->> 'soc_percent')::float8,
                    (measurements ->> 'soh_percent')::float8
                FROM latest_readings
                WHERE organization_id = %s AND site_id = %s AND kind = 'battery'""",
                key,
            )
        }
        return SiteData(
            timezone=ZoneInfo(site[0]),
            assets=assets,
            tariffs=tariffs,
            batteries=batteries,
            solar_kw=_hourly(connection, "solar_hourly", key, solar_sources(assets), now),
            load_kw=_hourly(connection, "load_hourly", key, load_sources(assets), now),
        )


def _record_check(
    connection: Connection, key: SiteKey, problems: Sequence[Problem], again: timedelta
) -> None:
    connection.execute(
        """INSERT INTO planning_checks
            (organization_id, site_id, checked_at, next_check_at, problems)
        VALUES (%s, %s, now(), now() + %s, %s)
        ON CONFLICT (organization_id, site_id) DO UPDATE
        SET checked_at = excluded.checked_at, next_check_at = excluded.next_check_at,
            problems = excluded.problems""",
        (*key, again, [str(problem) for problem in problems]),
    )


def postpone(connection: Connection, key: SiteKey, again: timedelta) -> None:
    """Schedule another check without touching what the last one found."""
    connection.execute(
        """INSERT INTO planning_checks (organization_id, site_id, next_check_at)
        VALUES (%s, %s, now() + %s)
        ON CONFLICT (organization_id, site_id) DO UPDATE
        SET next_check_at = excluded.next_check_at""",
        (*key, again),
    )


def save_problems(
    connection: Connection, key: SiteKey, problems: Sequence[Problem], again: timedelta
) -> None:
    with connection.transaction():
        _record_check(connection, key, problems, again)


def save_plan(connection: Connection, key: SiteKey, plan: Plan, again: timedelta) -> None:
    """Replace the plan still waiting for a decision. An approved one stays."""
    with connection.transaction():
        connection.execute(
            """UPDATE energy_plans SET status = 'expired'
            WHERE organization_id = %s AND site_id = %s AND status = 'proposed'""",
            key,
        )
        connection.execute(
            """DELETE FROM energy_plans
            WHERE organization_id = %s AND site_id = %s AND decided_at IS NULL
                AND created_at < now() - %s""",
            (*key, timedelta(days=UNDECIDED_DAYS)),
        )
        connection.execute(
            """INSERT INTO energy_plans (organization_id, site_id, starts_at, ends_at,
                model_version, currency, costs, inputs, forecasts, intervals)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                *key,
                plan.starts_at,
                plan.ends_at,
                MODEL_VERSION,
                plan.currency,
                Jsonb(plan.costs),
                Jsonb(plan.inputs),
                Jsonb(plan.forecasts),
                Jsonb(plan.intervals),
            ),
        )
        _record_check(connection, key, [], again)
