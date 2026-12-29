"""Turns what is known about a site into a plan for the next 24 hours."""

from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from aton_planner import optimizer
from aton_planner.forecast import Forecast, forecast, whole_days
from aton_planner.optimizer import Battery, Cost, Step
from aton_planner.problems import Problem, UnplannableError
from aton_planner.tariff import Tariff, prices

MODEL_VERSION = "energy-planner/1"
INTERVAL_MINUTES = 15
INTERVAL = timedelta(minutes=INTERVAL_MINUTES)
INTERVALS = 96
DEFAULT_EFFICIENCY_PERCENT = 95.0
SOC_SLACK_PERCENT = 0.5
"""A battery resting at a limit may read slightly past it."""

SOLAR_TYPES = ("SOLAR_INVERTER", "SOLAR_ARRAY")
"""An inverter already includes its panels, so adding both would count them twice."""
BATTERY_LIMITS = (
    "capacity_kwh",
    "min_soc_percent",
    "max_soc_percent",
    "max_charge_kw",
    "max_discharge_kw",
)
GRID_LIMITS = ("import_limit_kw", "export_limit_kw")


@dataclass(frozen=True)
class Asset:
    id: str
    type: str
    stale_after_seconds: int
    configuration: Mapping[str, float]


@dataclass(frozen=True)
class BatteryState:
    occurred_at: datetime
    soc_percent: float
    soh_percent: float


@dataclass(frozen=True)
class SiteData:
    timezone: ZoneInfo
    assets: Sequence[Asset]
    tariffs: Sequence[Tariff]
    batteries: Mapping[str, BatteryState]
    """Latest reading of each battery."""
    solar_kw: Mapping[datetime, float]
    load_kw: Mapping[datetime, float]
    """Hourly means keyed by the start of the hour, only where every source has readings."""


@dataclass(frozen=True)
class Plan:
    starts_at: datetime
    ends_at: datetime
    currency: str
    costs: dict[str, Any]
    inputs: dict[str, Any]
    forecasts: dict[str, Any]
    intervals: list[dict[str, Any]]


def solar_sources(assets: Sequence[Asset]) -> list[Asset]:
    for kind in SOLAR_TYPES:
        if found := [asset for asset in assets if asset.type == kind]:
            return found
    return []


def load_sources(assets: Sequence[Asset]) -> list[Asset]:
    return [asset for asset in assets if asset.type == "ENERGY_LOAD"]


def next_interval(now: datetime) -> datetime:
    """The first interval that has not started yet."""
    hour = now.astimezone(UTC).replace(minute=0, second=0, microsecond=0)
    passed = -((hour - now) // INTERVAL)
    return hour + passed * INTERVAL


def _battery(assets: Sequence[Asset], states: Mapping[str, BatteryState], now: datetime) -> Battery:
    if not assets:
        raise UnplannableError(Problem.NO_BATTERY)
    if len(assets) > 1:
        raise UnplannableError(Problem.MULTIPLE_BATTERIES)
    [asset] = assets
    limits = asset.configuration
    if any(name not in limits for name in BATTERY_LIMITS):
        raise UnplannableError(Problem.BATTERY_LIMITS)
    state = states.get(asset.id)
    if state is None or now - state.occurred_at > timedelta(seconds=asset.stale_after_seconds):
        raise UnplannableError(Problem.BATTERY_STALE)
    low, high = limits["min_soc_percent"], limits["max_soc_percent"]
    if not low - SOC_SLACK_PERCENT <= state.soc_percent <= high + SOC_SLACK_PERCENT:
        raise UnplannableError(Problem.BATTERY_OUT_OF_RANGE)
    if state.soh_percent <= 0:
        raise UnplannableError(Problem.BATTERY_OUT_OF_RANGE)
    return Battery(
        usable_kwh=limits["capacity_kwh"] * state.soh_percent / 100,
        soc_percent=min(max(state.soc_percent, low), high),
        min_soc_percent=low,
        max_soc_percent=high,
        max_charge_kw=limits["max_charge_kw"],
        max_discharge_kw=limits["max_discharge_kw"],
        charge_efficiency=limits.get("charge_efficiency_percent", DEFAULT_EFFICIENCY_PERCENT) / 100,
        discharge_efficiency=limits.get("discharge_efficiency_percent", DEFAULT_EFFICIENCY_PERCENT)
        / 100,
        wear_cost_per_kwh=limits.get("wear_cost_per_kwh", 0.0),
    )


def _forecast_summary(
    sources: Sequence[Asset], result: Forecast, kw: list[float]
) -> dict[str, Any]:
    return {
        "asset_ids": [asset.id for asset in sources],
        "model": result.model,
        "history_days": result.days,
        "tested_days": result.tested_days,
        "scores": {name: asdict(score) for name, score in result.scores.items()},
        "energy_kwh": sum(kw) * INTERVAL_MINUTES / 60,
    }


def _cost_summary(cost: Cost, steps: Sequence[Step]) -> dict[str, float]:
    hours = INTERVAL_MINUTES / 60
    return {
        "total": cost.total,
        "energy": cost.energy,
        "wear": cost.wear,
        "stored": cost.stored,
        "imported_kwh": hours * sum(max(step.grid_kw, 0) for step in steps),
        "exported_kwh": hours * sum(max(-step.grid_kw, 0) for step in steps),
        "unserved_kwh": hours * sum(step.unserved_kw for step in steps),
    }


def _rounded(value: Any) -> Any:
    """Drop digits below what the solver guarantees."""
    if isinstance(value, float):
        return round(value, 4) + 0.0  # Adding zero turns -0.0 into 0.0.
    if isinstance(value, dict):
        return {key: _rounded(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_rounded(item) for item in value]
    return value


def make_plan(data: SiteData, now: datetime) -> Plan:
    """Raises UnplannableError with everything that is missing, not only the first problem."""
    solar = solar_sources(data.assets)
    load = load_sources(data.assets)
    batteries = [asset for asset in data.assets if asset.type == "BATTERY_SYSTEM"]
    grid = [asset for asset in data.assets if asset.type == "GRID_CONNECTION"]
    starts_at = next_interval(now)
    starts = [starts_at + index * INTERVAL for index in range(INTERVALS)]
    current_hour = now.astimezone(UTC).replace(minute=0, second=0, microsecond=0)
    problems: list[Problem] = []

    try:
        price = prices(data.tariffs, starts, INTERVAL_MINUTES, data.timezone)
    except UnplannableError as missing:
        problems += missing.problems
    try:
        battery = _battery(batteries, data.batteries, now)
    except UnplannableError as missing:
        problems += missing.problems
    if not grid:
        problems.append(Problem.NO_GRID)
    elif any(name not in asset.configuration for asset in grid for name in GRID_LIMITS):
        problems.append(Problem.GRID_LIMITS)
    solar_days = whole_days(data.solar_kw, current_hour, data.timezone)
    load_days = whole_days(data.load_kw, current_hour, data.timezone)
    if not solar:
        problems.append(Problem.NO_SOLAR)
    elif not solar_days:
        problems.append(Problem.SOLAR_HISTORY)
    if not load:
        problems.append(Problem.NO_LOAD)
    elif not load_days:
        problems.append(Problem.LOAD_HISTORY)
    if problems:
        raise UnplannableError(*problems)

    solar_forecast, load_forecast = forecast(solar_days), forecast(load_days)
    locals_ = [start.astimezone(data.timezone) for start in starts]
    solar_kw = [solar_forecast.at(local) for local in locals_]
    load_kw = [load_forecast.at(local) for local in locals_]
    limits = {name: sum(asset.configuration[name] for asset in grid) for name in GRID_LIMITS}
    site = optimizer.Site(
        hours=INTERVAL_MINUTES / 60,
        solar_kw=[value for value, _, _ in solar_kw],
        load_kw=[value for value, _, _ in load_kw],
        buy=price.buy,
        sell=price.sell,
        battery=battery,
        **limits,
    )
    steps = optimizer.optimize(site)
    reference = optimizer.self_consumption(site)

    intervals = []
    soc = battery.soc_percent
    for index, (step, baseline) in enumerate(zip(steps, reference, strict=True)):
        intervals.append(
            {
                "starts_at": starts[index].isoformat().replace("+00:00", "Z"),
                "solar_kw": solar_kw[index][0],
                "solar_low_kw": solar_kw[index][1],
                "solar_high_kw": solar_kw[index][2],
                "load_kw": load_kw[index][0],
                "load_low_kw": load_kw[index][1],
                "load_high_kw": load_kw[index][2],
                "import_price_per_kwh": price.buy[index],
                "export_price_per_kwh": price.sell[index],
                "battery_kw": step.battery_kw,
                "grid_kw": step.grid_kw,
                "soc_percent": step.soc_percent,
                "baseline_battery_kw": baseline.battery_kw,
                "baseline_grid_kw": baseline.grid_kw,
                "baseline_soc_percent": baseline.soc_percent,
                "reason": optimizer.reason(site, index, step, soc),
                "constraints": optimizer.constraints(site, step),
            }
        )
        soc = step.soc_percent

    [asset] = batteries
    state = data.batteries[asset.id]
    result: dict[str, Any] = _rounded(
        {
            "costs": {
                "plan": _cost_summary(optimizer.cost(site, steps), steps),
                "baseline": _cost_summary(optimizer.cost(site, reference), reference),
            },
            "inputs": {
                "battery": {
                    "asset_id": asset.id,
                    "read_at": state.occurred_at.astimezone(UTC).isoformat().replace("+00:00", "Z"),
                    "soc_percent": battery.soc_percent,
                    "soh_percent": state.soh_percent,
                    "capacity_kwh": asset.configuration["capacity_kwh"],
                    "min_soc_percent": battery.min_soc_percent,
                    "max_soc_percent": battery.max_soc_percent,
                    "max_charge_kw": battery.max_charge_kw,
                    "max_discharge_kw": battery.max_discharge_kw,
                    "charge_efficiency_percent": battery.charge_efficiency * 100,
                    "discharge_efficiency_percent": battery.discharge_efficiency * 100,
                    "efficiency_assumed": not {
                        "charge_efficiency_percent",
                        "discharge_efficiency_percent",
                    }
                    <= asset.configuration.keys(),
                    "wear_cost_per_kwh": battery.wear_cost_per_kwh,
                },
                "grid": limits,
                "stored_price_per_kwh": site.stored_price,
            },
            "forecasts": {
                "solar": _forecast_summary(solar, solar_forecast, list(site.solar_kw)),
                "load": _forecast_summary(load, load_forecast, list(site.load_kw)),
            },
            "intervals": intervals,
        }
    )
    return Plan(
        starts_at=starts_at,
        ends_at=starts_at + INTERVALS * INTERVAL,
        currency=price.currency,
        **result,
    )
