"""Turns a scenario into a deterministic sequence of telemetry messages."""

import hashlib
import json
import uuid
from collections.abc import Iterator
from dataclasses import asdict
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from aton_simulator.config import DeviceFault, GridOutage, LoadPeak, Scenario
from aton_simulator.faults import deliver
from aton_simulator.message import Message
from aton_simulator.models import (
    BatteryModel,
    GridModel,
    LoadModel,
    WeatherModel,
    balance,
    module_temperature,
    solar_power_kw,
)


def run_id(scenario: Scenario) -> uuid.UUID:
    """Identify a run by its full configuration.

    The same configuration always yields the same event IDs, so running it again
    is recognized downstream as a resend and not as new data. The duration is left
    out: a longer run repeats the shorter one and then continues it.
    """
    # The offset of `start` does not change the instant it denotes.
    config = {**asdict(scenario), "start": scenario.start.astimezone(UTC).isoformat()}
    del config["duration_hours"]
    digest = hashlib.sha256(json.dumps(config, sort_keys=True).encode()).hexdigest()
    return uuid.uuid5(uuid.NAMESPACE_URL, f"https://aton.dev/simulation/{digest}")


def readings(scenario: Scenario, since: datetime | None = None) -> Iterator[Message]:
    """Yield what every device measures at every step, before any device fault.

    A reading describes the start of its interval: power holds until the next
    step, while SOC and accumulated energy do not include it yet.

    Steps before `since` are computed but not yielded, which is much faster.
    """
    timezone = ZoneInfo(scenario.site.timezone)
    interval = scenario.interval_seconds
    hours = interval / 3600
    weather = WeatherModel(scenario.weather, scenario.site.latitude_deg, interval, scenario.seed)
    load = LoadModel(scenario.load, interval, scenario.seed)
    grid = GridModel(scenario.grid, interval, scenario.seed)
    battery = BatteryModel(scenario.battery)
    outages = [event for event in scenario.events if isinstance(event, GridOutage)]
    peaks = [event for event in scenario.events if isinstance(event, LoadPeak)]
    run = run_id(scenario)
    solar_kwh = load_kwh = imported_kwh = exported_kwh = 0.0

    for step in range(scenario.steps):
        at = scenario.start.astimezone(UTC) + timedelta(seconds=step * interval)
        local = at.astimezone(timezone)
        elapsed = step * hours

        irradiance, ambient = weather.sample(local)
        module = module_temperature(scenario.solar, irradiance, ambient)
        demand = load.demand_kw(local) + sum(p.extra_kw for p in peaks if p.active(elapsed))
        grid_available = not any(outage.active(elapsed) for outage in outages)
        grid_voltage, frequency = grid.sample(grid_available)
        flow = balance(
            solar_power_kw(scenario.solar, irradiance, module),
            demand,
            battery,
            scenario.grid,
            grid_available,
            hours,
        )
        battery_voltage = battery.voltage_v()

        measured: list[tuple[str, str, dict[str, float]]] = [
            (
                "solar",
                scenario.solar.asset_id,
                {
                    "irradiance_w_m2": irradiance,
                    "ambient_temperature_c": ambient,
                    "module_temperature_c": module,
                    "power_kw": flow.solar_kw,
                    "energy_total_kwh": solar_kwh,
                },
            ),
            (
                "battery",
                scenario.battery.asset_id,
                {
                    "soc_percent": battery.soc_percent,
                    "soh_percent": battery.soh_percent,
                    "voltage_v": battery_voltage,
                    "current_a": flow.battery_kw * 1000 / battery_voltage,
                    "temperature_c": battery.temperature_c(ambient, flow.battery_kw),
                    "power_kw": flow.battery_kw,
                },
            ),
            (
                "load",
                scenario.load.asset_id,
                {"power_kw": flow.load_kw, "energy_total_kwh": load_kwh},
            ),
            (
                "grid",
                scenario.grid.asset_id,
                {
                    "power_kw": flow.grid_kw,
                    "energy_imported_total_kwh": imported_kwh,
                    "energy_exported_total_kwh": exported_kwh,
                    "voltage_v": grid_voltage,
                    "frequency_hz": frequency,
                },
            ),
        ]
        for kind, asset, payload in measured if since is None or at >= since else ():
            yield Message(
                topic=f"aton/v1/{scenario.organization_id}/{scenario.site.id}/{asset}/telemetry",
                occurred_at=at,
                send_at=at,
                body={
                    "event_id": str(uuid.uuid5(run, f"{asset}/{step}")),
                    "event_type": f"telemetry.{kind}.reading",
                    "schema_version": 1,
                    "occurred_at": at.isoformat().replace("+00:00", "Z"),
                    "sequence": step,
                    "correlation_id": str(run),
                    "payload": {key: round(value, 6) for key, value in payload.items()},
                },
            )

        solar_kwh += flow.solar_kw * hours
        load_kwh += flow.load_kw * hours
        imported_kwh += max(flow.grid_kw, 0.0) * hours
        exported_kwh += max(-flow.grid_kw, 0.0) * hours
        battery.advance(flow.battery_kw, hours)


def simulate(scenario: Scenario, since: datetime | None = None) -> Iterator[Message]:
    """Yield the messages the platform receives, in the order they are sent.

    With `since`, leave out what was measured before it. The rest is identical.
    """
    if any(isinstance(event, DeviceFault) for event in scenario.events):
        # Faults draw random numbers per message, so they need to see them all.
        messages = deliver(scenario, readings(scenario))
        return (m for m in messages if since is None or m.occurred_at >= since)
    return deliver(scenario, readings(scenario, since))
