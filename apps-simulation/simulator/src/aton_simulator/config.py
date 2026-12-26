"""Scenario configuration, loaded from versioned JSON files.

A scenario file may name another one in "extends" and hold only what differs.
"""

import json
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Literal
from zoneinfo import ZoneInfo


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


@dataclass(frozen=True)
class Site:
    id: str
    timezone: str
    latitude_deg: float

    def __post_init__(self) -> None:
        ZoneInfo(self.timezone)
        _require(-90 <= self.latitude_deg <= 90, "site.latitude_deg must be between -90 and 90")


@dataclass(frozen=True)
class Weather:
    clear_sky_peak_w_m2: float
    cloudiness: float
    temperature_min_c: float
    temperature_max_c: float

    def __post_init__(self) -> None:
        _require(
            0 <= self.clear_sky_peak_w_m2 <= 1500,
            "weather.clear_sky_peak_w_m2 must be between 0 and 1500",
        )
        _require(0 <= self.cloudiness <= 1, "weather.cloudiness must be between 0 and 1")
        _require(
            self.temperature_min_c <= self.temperature_max_c,
            "weather.temperature_min_c must not exceed temperature_max_c",
        )


@dataclass(frozen=True)
class Solar:
    asset_id: str
    nominal_power_kw: float
    inverter_limit_kw: float
    system_losses: float
    temperature_coefficient_per_c: float
    noct_c: float

    def __post_init__(self) -> None:
        _require(self.nominal_power_kw > 0, "solar.nominal_power_kw must be positive")
        _require(self.inverter_limit_kw > 0, "solar.inverter_limit_kw must be positive")
        _require(0 <= self.system_losses < 1, "solar.system_losses must be in [0, 1)")


@dataclass(frozen=True)
class Battery:
    asset_id: str
    capacity_kwh: float
    initial_soc_percent: float
    min_soc_percent: float
    max_soc_percent: float
    soh_percent: float
    max_charge_kw: float
    max_discharge_kw: float
    charge_efficiency: float
    discharge_efficiency: float
    nominal_voltage_v: float
    soh_loss_per_cycle_percent: float

    def __post_init__(self) -> None:
        _require(self.capacity_kwh > 0, "battery.capacity_kwh must be positive")
        _require(
            0 <= self.min_soc_percent <= self.initial_soc_percent <= self.max_soc_percent <= 100,
            "battery SOC must satisfy 0 <= min <= initial <= max <= 100",
        )
        _require(0 < self.soh_percent <= 100, "battery.soh_percent must be in (0, 100]")
        _require(
            self.max_charge_kw >= 0 and self.max_discharge_kw >= 0,
            "battery power limits must not be negative",
        )
        _require(
            0 < self.charge_efficiency <= 1 and 0 < self.discharge_efficiency <= 1,
            "battery efficiencies must be in (0, 1]",
        )
        _require(self.nominal_voltage_v > 0, "battery.nominal_voltage_v must be positive")
        _require(
            0 <= self.soh_loss_per_cycle_percent < 1,
            "battery.soh_loss_per_cycle_percent must be in [0, 1)",
        )


@dataclass(frozen=True)
class Load:
    asset_id: str
    hourly_kw: tuple[float, ...]
    """Demand at each full hour of the local day."""
    variability: float
    """Standard deviation of the demand, as a fraction of the profile."""

    def __post_init__(self) -> None:
        _require(len(self.hourly_kw) == 24, "load.hourly_kw must have 24 values")
        _require(min(self.hourly_kw) >= 0, "load.hourly_kw must not be negative")
        _require(0 <= self.variability <= 1, "load.variability must be between 0 and 1")


@dataclass(frozen=True)
class Grid:
    asset_id: str
    nominal_voltage_v: float
    nominal_frequency_hz: float
    import_limit_kw: float
    export_limit_kw: float

    def __post_init__(self) -> None:
        _require(
            self.import_limit_kw >= 0 and self.export_limit_kw >= 0,
            "grid limits must not be negative",
        )


@dataclass(frozen=True)
class Event:
    """Something that happens during a window, in hours since the scenario start."""

    start_hour: float
    end_hour: float

    def __post_init__(self) -> None:
        _require(0 <= self.start_hour < self.end_hour, "event needs 0 <= start_hour < end_hour")

    def active(self, hour: float) -> bool:
        return self.start_hour <= hour < self.end_hour


@dataclass(frozen=True)
class GridOutage(Event):
    type: Literal["grid_outage"]


@dataclass(frozen=True)
class LoadPeak(Event):
    type: Literal["load_peak"]
    extra_kw: float


@dataclass(frozen=True)
class DeviceFault(Event):
    """A fault of the device or its connection. It never changes the physics."""

    type: str
    probability: float = 1
    """Chance of affecting each message in the window."""
    asset_id: str | None = None
    """Affected device; all of them when absent."""

    def __post_init__(self) -> None:
        super().__post_init__()
        _require(0 < self.probability <= 1, "fault probability must be in (0, 1]")


@dataclass(frozen=True)
class Offline(DeviceFault):
    """Messages are lost, which leaves a gap in the sequence."""


@dataclass(frozen=True)
class Duplicated(DeviceFault):
    """The same message is sent twice."""


@dataclass(frozen=True)
class Delayed(DeviceFault):
    """Messages arrive late by a random time, hence also out of order."""

    max_delay_seconds: float = 600

    def __post_init__(self) -> None:
        super().__post_init__()
        _require(self.max_delay_seconds > 0, "max_delay_seconds must be positive")


@dataclass(frozen=True)
class InvalidReading(DeviceFault):
    """A sensor reports a fixed wrong value."""

    field: str = ""
    value: float = 0

    def __post_init__(self) -> None:
        super().__post_init__()
        _require(
            self.field != "" and self.asset_id is not None,
            "invalid_reading needs asset_id and field",
        )


EVENT_TYPES: dict[str, type[Event]] = {
    "grid_outage": GridOutage,
    "load_peak": LoadPeak,
    "offline": Offline,
    "duplicated": Duplicated,
    "delayed": Delayed,
    "invalid_reading": InvalidReading,
}


@dataclass(frozen=True)
class Scenario:
    name: str
    version: int
    seed: int
    start: datetime
    duration_hours: float
    interval_seconds: int
    organization_id: str
    site: Site
    weather: Weather
    solar: Solar
    battery: Battery
    load: Load
    grid: Grid
    events: tuple[Event, ...]

    def __post_init__(self) -> None:
        _require(self.start.tzinfo is not None, "start must include a UTC offset")
        _require(self.duration_hours > 0, "duration_hours must be positive")
        _require(self.interval_seconds > 0, "interval_seconds must be positive")
        assets = self.assets
        _require(len(set(assets)) == len(assets), "asset IDs must be unique within the site")
        for event in self.events:
            if isinstance(event, DeviceFault) and event.asset_id is not None:
                _require(event.asset_id in assets, f"event names unknown asset {event.asset_id}")

    @property
    def assets(self) -> list[str]:
        return [asset.asset_id for asset in (self.solar, self.battery, self.load, self.grid)]

    @property
    def devices(self) -> list[str]:
        """MQTT usernames of the site's devices."""
        return [f"{self.organization_id}/{self.site.id}/{asset}" for asset in self.assets]

    @property
    def steps(self) -> int:
        return int(self.duration_hours * 3600 // self.interval_seconds)


def _parse_event(data: dict[str, Any]) -> Event:
    _require(data.get("type") in EVENT_TYPES, f"unknown event type {data.get('type')!r}")
    return EVENT_TYPES[data["type"]](**data)


def parse_scenario(data: dict[str, Any]) -> Scenario:
    """Build a scenario. Unknown or missing keys raise TypeError or KeyError."""
    return Scenario(
        **{
            **data,
            "start": datetime.fromisoformat(data["start"]),
            "site": Site(**data["site"]),
            "weather": Weather(**data["weather"]),
            "solar": Solar(**data["solar"]),
            "battery": Battery(**data["battery"]),
            "load": Load(**{**data["load"], "hourly_kw": tuple(data["load"]["hourly_kw"])}),
            "grid": Grid(**data["grid"]),
            "events": tuple(_parse_event(event) for event in data["events"]),
        }
    )


def _merge(base: dict[str, Any], changes: dict[str, Any]) -> dict[str, Any]:
    """Merge objects key by key. Any other value, lists included, is replaced."""
    merged = dict(base)
    for key, value in changes.items():
        current = merged.get(key)
        nested = isinstance(current, dict) and isinstance(value, dict)
        merged[key] = _merge(merged[key], value) if nested else value
    return merged


def _read(path: Path) -> dict[str, Any]:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    parent = data.pop("extends", None)
    return data if parent is None else _merge(_read(path.parent / parent), data)


def load_scenario(path: Path) -> Scenario:
    return parse_scenario(_read(path))
