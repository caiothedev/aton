import dataclasses
import json
from collections import Counter
from datetime import UTC, datetime, timedelta
from functools import cache
from pathlib import Path
from typing import Any

import pytest
from jsonschema import Draft202012Validator
from referencing import Registry, Resource

from aton_simulator.cli import apply_overrides, build_parser, follow_clock, main, recent_start
from aton_simulator.config import Scenario, load_scenario, parse_scenario
from aton_simulator.message import Message
from aton_simulator.models import BatteryModel, balance, solar_power_kw
from aton_simulator.simulation import readings, simulate

PROJECT = Path(__file__).parents[1]
SCHEMAS = PROJECT.parents[1] / "packages" / "contracts" / "schemas"
SCENARIOS = sorted((PROJECT / "scenarios").glob("*.json"))
STEPS = 24 * 60

every_scenario = pytest.mark.parametrize("path", SCENARIOS, ids=lambda p: p.stem)


def scenario(name: str) -> Scenario:
    return load_scenario(PROJECT / "scenarios" / f"{name}.json")


@pytest.fixture
def sunny() -> Scenario:
    return scenario("sunny-day")


@pytest.fixture(scope="module")
def validator() -> Draft202012Validator:
    schemas: dict[str, Any] = {
        p.name: json.loads(p.read_text(encoding="utf-8")) for p in SCHEMAS.glob("*.json")
    }
    registry: Registry[Any] = Registry().with_resources(
        (schema["$id"], Resource.from_contents(schema)) for schema in schemas.values()
    )
    return Draft202012Validator(
        schemas["device-message.v1.schema.json"],
        registry=registry,
        format_checker=Draft202012Validator.FORMAT_CHECKER,
    )


@cache
def physics(path: Path) -> list[Message]:
    """Readings shared by the tests that only inspect them."""
    return list(readings(load_scenario(path)))


def payloads(messages: list[Message], kind: str) -> list[dict[str, float]]:
    event_type = f"telemetry.{kind}.reading"
    return [m.body["payload"] for m in messages if m.body["event_type"] == event_type]


def sent(messages: list[Message], asset: str) -> list[Message]:
    return [m for m in messages if m.topic.split("/")[-2] == asset]


# --- Physics, in every scenario ---


@every_scenario
def test_measurements_satisfy_the_contract(path: Path, validator: Draft202012Validator) -> None:
    messages = physics(path)
    assert len(messages) == 4 * STEPS
    for message in messages:
        validator.validate(json.loads(message.encode()))


@every_scenario
def test_power_is_balanced_and_within_limits(path: Path) -> None:
    config = load_scenario(path)
    messages = physics(path)
    solar, battery, load, grid = (
        payloads(messages, kind) for kind in ("solar", "battery", "load", "grid")
    )
    for s, b, c, g in zip(solar, battery, load, grid, strict=True):
        assert s["power_kw"] + g["power_kw"] == pytest.approx(
            c["power_kw"] + b["power_kw"], abs=1e-5
        )
        assert 0 <= s["power_kw"] <= config.solar.inverter_limit_kw
        assert -config.grid.export_limit_kw <= g["power_kw"] <= config.grid.import_limit_kw
        assert -config.battery.max_discharge_kw <= b["power_kw"] <= config.battery.max_charge_kw
        assert (
            config.battery.min_soc_percent - 1e-6
            <= b["soc_percent"]
            <= config.battery.max_soc_percent + 1e-6
        )
        assert b["voltage_v"] * b["current_a"] / 1000 == pytest.approx(b["power_kw"], abs=1e-4)


@every_scenario
def test_energy_counters_integrate_power(path: Path) -> None:
    messages = physics(path)
    grid = payloads(messages, "grid")
    for values, total in [
        ([p["power_kw"] for p in payloads(messages, "solar")], payloads(messages, "solar")),
        ([p["power_kw"] for p in payloads(messages, "load")], payloads(messages, "load")),
    ]:
        assert total[-1]["energy_total_kwh"] == pytest.approx(sum(values[:-1]) / 60, abs=1e-3)
    imported = sum(max(p["power_kw"], 0) for p in grid[:-1]) / 60
    exported = sum(max(-p["power_kw"], 0) for p in grid[:-1]) / 60
    assert grid[-1]["energy_imported_total_kwh"] == pytest.approx(imported, abs=1e-3)
    assert grid[-1]["energy_exported_total_kwh"] == pytest.approx(exported, abs=1e-3)


# --- Reproducibility ---


@every_scenario
def test_same_configuration_gives_identical_output(path: Path) -> None:
    assert list(simulate(load_scenario(path))) == list(simulate(load_scenario(path)))


def test_equivalent_offsets_are_the_same_run(sunny: Scenario) -> None:
    utc = dataclasses.replace(sunny, start=datetime.fromisoformat("2026-01-15T03:00:00+00:00"))
    assert list(simulate(sunny)) == list(simulate(utc))


def test_a_longer_run_continues_the_shorter_one(sunny: Scenario) -> None:
    longer = list(simulate(dataclasses.replace(sunny, duration_hours=72)))
    assert len(longer) == 3 * 4 * STEPS
    assert longer[: 4 * STEPS] == list(simulate(sunny))


@pytest.mark.parametrize("name", ["sunny-day", "grid-outage", "unreliable-network"])
def test_skipping_the_past_does_not_change_the_rest(name: str) -> None:
    config = scenario(name)
    since = config.start + timedelta(hours=15)
    expected = [m for m in simulate(config) if m.occurred_at >= since]
    assert 0 < len(expected) < 4 * STEPS
    assert list(simulate(config, since)) == expected


def test_live_sends_the_past_at_once_and_then_follows_the_clock(sunny: Scenario) -> None:
    clock = sunny.start + timedelta(minutes=10, seconds=30)
    waits: list[float] = []

    def sleep(seconds: float) -> None:
        nonlocal clock
        waits.append(seconds)
        clock += timedelta(seconds=seconds)

    short = dataclasses.replace(sunny, duration_hours=0.25)
    sent_at = [(m.send_at, clock) for m in follow_clock(simulate(short), lambda: clock, sleep)]
    assert len(sent_at) == 4 * 15
    assert all(due <= actual for due, actual in sent_at)
    assert waits == [30, 60, 60, 60]


@pytest.mark.parametrize(
    "arguments",
    [
        ["--live", "--speed", "1"],
        ["--live", "--hours", "2"],
        ["--live", "--start", "now"],
        ["--credentials-stdin", "--start", "now"],
        ["--credentials-stdin", "--start", "now", "--speed", "60"],
    ],
)
def test_options_that_would_send_useless_data_are_refused(
    arguments: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("sys.argv", ["aton-simulator", *arguments])
    with pytest.raises(SystemExit) as refusal:
        main()
    assert refusal.value.code == 2


@pytest.mark.parametrize(
    ("now", "expected"),
    [
        ("2026-12-29T12:00:00+00:00", "2026-11-01T00:00:00-03:00"),
        ("2027-01-15T12:00:00+00:00", "2026-12-01T00:00:00-03:00"),
        # Still February in São Paulo.
        ("2027-03-01T02:00:00+00:00", "2027-01-01T00:00:00-03:00"),
    ],
)
def test_default_start_is_the_first_day_of_the_previous_month(now: str, expected: str) -> None:
    start = recent_start("America/Sao_Paulo", datetime.fromisoformat(now))
    assert start.isoformat() == expected


def test_only_live_keeps_the_scenario_start(sunny: Scenario) -> None:
    def start(*arguments: str) -> datetime:
        return apply_overrides(sunny, build_parser().parse_args(arguments)).start

    assert timedelta(days=27) < datetime.now(UTC) - start() < timedelta(days=63)
    assert start("--live") == sunny.start
    assert start("--start", "2026-05-01T00:00:00Z") == datetime(2026, 5, 1, tzinfo=UTC)


def test_seed_changes_data_and_ids(sunny: Scenario) -> None:
    first = list(simulate(sunny))
    other = list(simulate(dataclasses.replace(sunny, seed=43)))
    for kind in ("solar", "load", "grid"):
        assert payloads(first, kind) != payloads(other, kind)
    ids = {m.body["event_id"] for m in first}
    assert len(ids) == len(first)
    assert ids.isdisjoint(m.body["event_id"] for m in other)


# --- What each scenario is for ---


def test_sunny_day_follows_the_local_day(sunny: Scenario) -> None:
    messages = list(simulate(sunny))
    solar = payloads(messages, "solar")
    assert solar[0]["power_kw"] == solar[23 * 60]["power_kw"] == 0
    assert solar[12 * 60]["power_kw"] > 3
    grid = [p["power_kw"] for p in payloads(messages, "grid")]
    assert min(grid) < 0 < max(grid)


def test_clouds_and_ageing_reduce_energy(sunny: Scenario) -> None:
    def generated(s: Scenario) -> float:
        return payloads(list(simulate(s)), "solar")[-1]["energy_total_kwh"]

    def charged(s: Scenario) -> float:
        battery = payloads(list(simulate(s)), "battery")
        return sum(max(p["power_kw"], 0) for p in battery) / 60

    assert generated(scenario("cloudy-day")) < 0.9 * generated(sunny)
    assert charged(scenario("degraded-battery")) < 0.9 * charged(sunny)


def test_heat_wave_derates_the_modules() -> None:
    solar = payloads(list(simulate(scenario("heat-wave"))), "solar")
    assert max(p["ambient_temperature_c"] for p in solar) > 41
    assert max(p["module_temperature_c"] for p in solar) > 65


def test_consumption_peak_is_limited_to_its_window() -> None:
    with_peak = scenario("consumption-peak")
    peak = payloads(list(simulate(with_peak)), "load")
    normal = payloads(list(simulate(dataclasses.replace(with_peak, events=()))), "load")
    for step, (a, b) in enumerate(zip(peak, normal, strict=True)):
        extra = 6 if 18 * 60 <= step < 20.5 * 60 else 0
        assert a["power_kw"] - b["power_kw"] == pytest.approx(extra, abs=1e-5)


def test_grid_outage_islands_the_site() -> None:
    config = scenario("grid-outage")
    messages = list(simulate(config))
    grid, solar, load = (payloads(messages, kind) for kind in ("grid", "solar", "load"))
    connected = dataclasses.replace(config, events=())
    reference = payloads(list(simulate(connected)), "grid")
    for step in range(STEPS):
        outage = 10 * 60 <= step < 13 * 60 or 18.5 * 60 <= step < 23 * 60
        assert (grid[step]["voltage_v"] == 0) == outage
        if outage:
            assert grid[step]["power_kw"] == grid[step]["frequency_hz"] == 0
        else:
            assert grid[step]["voltage_v"] == reference[step]["voltage_v"]
    # At noon the surplus has nowhere to go; at night the battery runs out.
    assert min(p["power_kw"] for p in solar[10 * 60 : 13 * 60]) < 3
    assert min(p["power_kw"] for p in load[18 * 60 + 30 : 23 * 60]) == pytest.approx(0, abs=1e-5)


# --- Device faults ---


def test_faults_do_not_change_the_physics() -> None:
    for name in ("faulty-sensor", "offline-device", "unreliable-network"):
        config = scenario(name)
        clean = [m.body["payload"] for m in readings(dataclasses.replace(config, events=()))]
        assert [m.body["payload"] for m in readings(config)] == clean


def test_faulty_sensor_breaks_the_contract_only_in_its_window(
    validator: Draft202012Validator,
) -> None:
    messages = list(simulate(scenario("faulty-sensor")))
    invalid = [m for m in messages if not validator.is_valid(m.body)]
    battery = [m.body["sequence"] for m in sent(invalid, "battery_001")]
    assert battery == list(range(9 * 60, 11 * 60))
    solar = [m.body["sequence"] for m in sent(invalid, "solar_001")]
    assert solar[0] >= 13 * 60 and solar[-1] < 16 * 60
    assert 30 < len(solar) < 80
    assert len(battery) + len(solar) == len(invalid)


def test_offline_device_leaves_a_sequence_gap() -> None:
    messages = list(simulate(scenario("offline-device")))
    battery = [m.body["sequence"] for m in sent(messages, "battery_001")]
    assert battery == [*range(8 * 60), *range(int(10.5 * 60), STEPS)]
    assert 0.90 * STEPS < len(sent(messages, "load_001")) < STEPS
    assert len(sent(messages, "solar_001")) == STEPS


def test_unreliable_network_duplicates_and_reorders_without_losing() -> None:
    config = scenario("unreliable-network")
    messages = list(simulate(config))
    counts = Counter(m.body["event_id"] for m in messages)
    assert set(counts) == {m.body["event_id"] for m in readings(config)}
    assert set(counts.values()) == {1, 2}
    assert [m.send_at for m in messages] == sorted(m.send_at for m in messages)
    sequence = [m.body["sequence"] for m in sent(messages, "solar_001")]
    assert sequence != sorted(sequence)
    delays = [(m.send_at - m.occurred_at).total_seconds() for m in messages]
    assert min(delays) == 0
    assert 1200 < max(delays) <= 1800


# --- Models against hand calculations ---


def test_battery_matches_hand_calculation(sunny: Scenario) -> None:
    config = dataclasses.replace(
        sunny.battery,
        capacity_kwh=10,
        soh_percent=100,
        soh_loss_per_cycle_percent=0.5,
        initial_soc_percent=50,
        min_soc_percent=10,
        max_soc_percent=90,
        charge_efficiency=0.9,
        discharge_efficiency=0.9,
        max_charge_kw=5,
        max_discharge_kw=5,
    )
    charging = BatteryModel(config)
    charging.advance(2, hours=1)  # 2 kWh in, 1.8 kWh stored
    assert charging.soc_percent == pytest.approx(68)
    assert charging.soh_percent == pytest.approx(100 - 0.5 * 1.8 / 20)
    discharging = BatteryModel(config)
    discharging.advance(-1.8, hours=1)  # 1.8 kWh out, 2 kWh drawn
    assert discharging.soc_percent == pytest.approx(30)
    assert BatteryModel(config).limit_power(99, hours=1) == pytest.approx(4 / 0.9)
    assert BatteryModel(config).limit_power(-99, hours=1) == pytest.approx(-4 * 0.9)


@pytest.mark.parametrize(
    ("solar", "demand", "connected", "expected"),
    [
        # solar, battery, grid and load. The battery takes at most 3 kW either way.
        (5, 1, True, (5, 3, -1, 1)),
        (0, 5, True, (0, -3, 2, 5)),
        (9, 1, True, (6, 3, -2, 1)),  # export limit of 2 kW curtails solar
        (0, 8, True, (0, -3, 4, 7)),  # import limit of 4 kW leaves 1 kW unserved
        (5, 1, False, (4, 3, 0, 1)),
        (0, 5, False, (0, -3, 0, 3)),
    ],
)
def test_balance(
    sunny: Scenario, solar: float, demand: float, connected: bool, expected: tuple[float, ...]
) -> None:
    grid = dataclasses.replace(sunny.grid, import_limit_kw=4, export_limit_kw=2)
    flow = balance(solar, demand, BatteryModel(sunny.battery), grid, connected, hours=1 / 60)
    assert (flow.solar_kw, flow.battery_kw, flow.grid_kw, flow.load_kw) == pytest.approx(expected)


def test_solar_power_at_standard_conditions(sunny: Scenario) -> None:
    config = dataclasses.replace(sunny.solar, inverter_limit_kw=100)
    assert solar_power_kw(config, 1000, 25) == pytest.approx(6 * 0.86)
    assert solar_power_kw(config, 0, 25) == 0


# --- Configuration ---


def raw_scenario(**changes: Any) -> dict[str, Any]:
    text = (PROJECT / "scenarios" / "sunny-day.json").read_text(encoding="utf-8")
    return {**json.loads(text), **changes}


def test_extends_keeps_what_is_not_overridden(sunny: Scenario) -> None:
    cloudy = scenario("cloudy-day")
    assert cloudy.weather.cloudiness == 0.7
    assert cloudy.weather.temperature_min_c == sunny.weather.temperature_min_c
    assert cloudy.battery == sunny.battery


def test_scenarios_use_distinct_sites() -> None:
    sites = [load_scenario(path).site.id for path in SCENARIOS]
    assert len(set(sites)) == len(sites)


@pytest.mark.parametrize(
    ("changes", "message"),
    [
        ({"start": "2026-01-15T00:00:00"}, "UTC offset"),
        ({"events": [{"type": "meteor", "start_hour": 0, "end_hour": 1}]}, "unknown event type"),
        ({"events": [{"type": "offline", "start_hour": 2, "end_hour": 1}]}, "start_hour"),
        (
            {"events": [{"type": "offline", "start_hour": 0, "end_hour": 1, "asset_id": "x"}]},
            "unknown asset",
        ),
    ],
)
def test_invalid_scenarios_are_refused(changes: dict[str, Any], message: str) -> None:
    with pytest.raises(ValueError, match=message):
        parse_scenario(raw_scenario(**changes))


def test_unknown_keys_and_fields_are_refused() -> None:
    with pytest.raises(TypeError):
        parse_scenario(raw_scenario(unknown=1))
    fault = {
        "type": "invalid_reading",
        "start_hour": 0,
        "end_hour": 1,
        "asset_id": "battery_001",
        "field": "typo",
    }
    with pytest.raises(ValueError, match="typo"):
        list(simulate(parse_scenario(raw_scenario(events=[fault]))))
