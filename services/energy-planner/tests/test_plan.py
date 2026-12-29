import json
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from aton_planner.plan import Asset, BatteryState, SiteData, make_plan, next_interval, solar_sources
from aton_planner.problems import Problem, UnplannableError
from aton_planner.tariff import Period, Tariff

ZONE = ZoneInfo("America/Sao_Paulo")
NOW = datetime(2026, 12, 21, 15, 7, tzinfo=UTC)
LIMITS = {
    "capacity_kwh": 10,
    "min_soc_percent": 10,
    "max_soc_percent": 95,
    "max_charge_kw": 3,
    "max_discharge_kw": 3,
}
BATTERY = Asset("battery_001", "BATTERY_SYSTEM", 300, LIMITS)
GRID = Asset("grid_001", "GRID_CONNECTION", 300, {"import_limit_kw": 10, "export_limit_kw": 5})
SOLAR = Asset("solar_001", "SOLAR_ARRAY", 300, {})
LOAD = Asset("load_001", "ENERGY_LOAD", 300, {})


def data(days: int = 8) -> SiteData:
    hour = NOW.replace(minute=0)
    hours = [hour - timedelta(hours=n) for n in range(1, 24 * days + 1)]
    return SiteData(
        timezone=ZONE,
        assets=[BATTERY, GRID, SOLAR, LOAD],
        tariffs=[
            Tariff(
                date(2026, 1, 1),
                "BRL",
                0.75,
                0.4,
                (Period(frozenset(range(1, 8)), "18:00", "21:00", 1.2),),
            )
        ],
        batteries={"battery_001": BatteryState(NOW - timedelta(seconds=30), 40, 97)},
        solar_kw={h: 4.0 if 8 <= h.astimezone(ZONE).hour < 16 else 0.0 for h in hours},
        load_kw=dict.fromkeys(hours, 1.5),
    )


def problems(changed: SiteData) -> list[Problem]:
    with pytest.raises(UnplannableError) as failure:
        make_plan(changed, NOW)
    return failure.value.problems


def test_the_plan_starts_at_the_next_interval() -> None:
    assert next_interval(NOW) == datetime(2026, 12, 21, 15, 15, tzinfo=UTC)
    assert next_interval(NOW.replace(minute=30)) == NOW.replace(minute=30)
    assert next_interval(NOW.replace(minute=59)) == datetime(2026, 12, 21, 16, tzinfo=UTC)


def test_a_plan_covers_a_day_and_explains_itself() -> None:
    plan = make_plan(data(), NOW)
    assert plan.ends_at - plan.starts_at == timedelta(hours=24)
    assert len(plan.intervals) == 96
    assert plan.currency == "BRL"
    # 24 h of 1.5 kW, and 8 h of 4 kW.
    assert plan.forecasts["load"]["energy_kwh"] == pytest.approx(36)
    assert plan.forecasts["solar"]["energy_kwh"] == pytest.approx(32)
    assert plan.costs["plan"]["total"] <= plan.costs["baseline"]["total"]
    assert plan.inputs["battery"]["efficiency_assumed"] is True
    assert all(interval["reason"] for interval in plan.intervals)
    # It is stored as JSON, where NaN and infinity do not exist.
    json.dumps([plan.costs, plan.inputs, plan.forecasts, plan.intervals], allow_nan=False)


def test_configured_efficiencies_replace_the_default() -> None:
    limits = {**LIMITS, "charge_efficiency_percent": 90, "discharge_efficiency_percent": 92}
    site = replace(data(), assets=[replace(BATTERY, configuration=limits), GRID, SOLAR, LOAD])
    battery = make_plan(site, NOW).inputs["battery"]
    assert battery["charge_efficiency_percent"] == pytest.approx(90)
    assert battery["efficiency_assumed"] is False


def test_an_empty_site_lists_everything_that_is_missing() -> None:
    empty = SiteData(ZONE, [], [], {}, {}, {})
    assert problems(empty) == [
        Problem.NO_TARIFF,
        Problem.NO_BATTERY,
        Problem.NO_GRID,
        Problem.NO_SOLAR,
        Problem.NO_LOAD,
    ]


def test_each_missing_piece_has_its_own_problem() -> None:
    site = data()
    without_limits = replace(BATTERY, configuration={"capacity_kwh": 10})
    others = [GRID, SOLAR, LOAD]
    assert problems(replace(site, assets=[without_limits, *others])) == [Problem.BATTERY_LIMITS]
    second = replace(BATTERY, id="battery_002")
    assert problems(replace(site, assets=[BATTERY, second, *others])) == [
        Problem.MULTIPLE_BATTERIES
    ]
    meter = Asset("meter_001", "SMART_METER", 300, {})
    assert problems(replace(site, assets=[BATTERY, meter, SOLAR, LOAD])) == [Problem.NO_GRID]
    bare = replace(GRID, configuration={})
    assert problems(replace(site, assets=[BATTERY, bare, SOLAR, LOAD])) == [Problem.GRID_LIMITS]
    assert problems(data(days=0)) == [Problem.SOLAR_HISTORY, Problem.LOAD_HISTORY]
    assert problems(replace(site, batteries={})) == [Problem.BATTERY_STALE]
    old = BatteryState(NOW - timedelta(minutes=6), 40, 97)
    assert problems(replace(site, batteries={"battery_001": old})) == [Problem.BATTERY_STALE]


def test_soc_slightly_past_a_limit_is_accepted() -> None:
    site = data()

    def at(soc: float) -> SiteData:
        return replace(site, batteries={"battery_001": BatteryState(NOW, soc, 97)})

    assert make_plan(at(95.3), NOW).inputs["battery"]["soc_percent"] == 95
    assert problems(at(5)) == [Problem.BATTERY_OUT_OF_RANGE]


def test_inverters_already_include_the_panels() -> None:
    inverter = Asset("inverter_001", "SOLAR_INVERTER", 300, {})
    assert solar_sources([SOLAR, inverter]) == [inverter]
    assert solar_sources([SOLAR]) == [SOLAR]
