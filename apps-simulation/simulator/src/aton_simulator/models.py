"""Simplified physical models.

They aim at coherent data, not at engineering accuracy. Sign conventions:
battery power is positive while charging, and grid power while importing.
"""

import math
import random
from dataclasses import dataclass
from datetime import datetime

from aton_simulator.config import Battery, Grid, Load, Solar, Weather


def solar_elevation_sine(local: datetime, latitude_deg: float) -> float:
    """Sine of the solar elevation. Treats local clock time as solar time."""
    day = local.timetuple().tm_yday
    declination = math.radians(23.45) * math.sin(2 * math.pi * (284 + day) / 365)
    hour = local.hour + local.minute / 60 + local.second / 3600
    hour_angle = math.radians(15 * (hour - 12))
    latitude = math.radians(latitude_deg)
    return math.sin(latitude) * math.sin(declination) + math.cos(latitude) * math.cos(
        declination
    ) * math.cos(hour_angle)


class Drift:
    """Random value around zero, with unit variance, that changes gradually."""

    def __init__(self, seed: str, interval_seconds: int, correlation_seconds: float):
        self._random = random.Random(seed)
        self._memory = math.exp(-interval_seconds / correlation_seconds)
        self._value = self._random.gauss(0, 1)

    def next(self) -> float:
        noise = self._random.gauss(0, 1)
        self._value = self._memory * self._value + math.sqrt(1 - self._memory**2) * noise
        return self._value


class WeatherModel:
    """Irradiance and temperature with cloud cover that drifts over time."""

    def __init__(self, config: Weather, latitude_deg: float, interval_seconds: int, seed: int):
        self._config = config
        self._latitude_deg = latitude_deg
        self._cloud = Drift(f"{seed}/weather", interval_seconds, correlation_seconds=1200)

    def sample(self, local: datetime) -> tuple[float, float]:
        """Return irradiance in W/m² and ambient temperature in °C."""
        config = self._config
        cover = config.cloudiness * (0.5 + 0.5 * math.tanh(self._cloud.next()))
        clear_sky = config.clear_sky_peak_w_m2 * max(
            0.0, solar_elevation_sine(local, self._latitude_deg)
        )
        # The day is warmest around 15:00 and coldest around 03:00.
        hour = local.hour + local.minute / 60
        warmth = 0.5 + 0.5 * math.cos(2 * math.pi * (hour - 15) / 24)
        temperature = config.temperature_min_c + warmth * (
            config.temperature_max_c - config.temperature_min_c
        )
        return clear_sky * (1 - 0.8 * cover), temperature


class LoadModel:
    """Daily demand profile with gradual random variation."""

    def __init__(self, config: Load, interval_seconds: int, seed: int):
        self._config = config
        self._variation = Drift(f"{seed}/load", interval_seconds, correlation_seconds=900)

    def demand_kw(self, local: datetime) -> float:
        profile = self._config.hourly_kw
        fraction = (local.minute * 60 + local.second) / 3600
        expected = profile[local.hour] * (1 - fraction) + profile[(local.hour + 1) % 24] * fraction
        return max(0.0, expected * (1 + self._config.variability * self._variation.next()))


class GridModel:
    """Voltage and frequency, with small oscillations around the nominal values."""

    def __init__(self, config: Grid, interval_seconds: int, seed: int):
        self._config = config
        self._voltage = Drift(f"{seed}/voltage", interval_seconds, correlation_seconds=600)
        self._frequency = Drift(f"{seed}/frequency", interval_seconds, correlation_seconds=60)

    def sample(self, available: bool) -> tuple[float, float]:
        """Return voltage in V and frequency in Hz, both zero during an outage."""
        # Always advance, so an outage does not change the readings after it.
        voltage = self._config.nominal_voltage_v * (1 + 0.01 * self._voltage.next())
        frequency = self._config.nominal_frequency_hz + 0.02 * self._frequency.next()
        return (voltage, frequency) if available else (0.0, 0.0)


@dataclass(frozen=True)
class PowerFlow:
    """Actual power of each asset. solar + grid = load + battery always holds."""

    solar_kw: float
    battery_kw: float
    grid_kw: float
    load_kw: float


def balance(
    solar_available_kw: float,
    demand_kw: float,
    battery: "BatteryModel",
    grid: Grid,
    grid_available: bool,
    hours: float,
) -> PowerFlow:
    """Self-consumption strategy, the baseline for the future optimizer.

    The battery absorbs the solar surplus and covers the deficit. The grid takes
    the rest up to its limits. Past them, surplus solar is curtailed and demand
    that cannot be met is left unserved.
    """
    battery_kw = battery.limit_power(solar_available_kw - demand_kw, hours)
    export_limit = grid.export_limit_kw if grid_available else 0.0
    import_limit = grid.import_limit_kw if grid_available else 0.0
    needed_kw = demand_kw + battery_kw - solar_available_kw
    grid_kw = min(max(needed_kw, -export_limit), import_limit)
    return PowerFlow(
        solar_kw=solar_available_kw - max(grid_kw - needed_kw, 0.0),
        battery_kw=battery_kw,
        grid_kw=grid_kw,
        load_kw=demand_kw - max(needed_kw - grid_kw, 0.0),
    )


def module_temperature(config: Solar, irradiance_w_m2: float, ambient_c: float) -> float:
    """NOCT approximation of the module temperature."""
    return ambient_c + (config.noct_c - 20) * irradiance_w_m2 / 800


def solar_power_kw(config: Solar, irradiance_w_m2: float, module_c: float) -> float:
    derating = 1 + config.temperature_coefficient_per_c * (module_c - 25)
    power = config.nominal_power_kw * irradiance_w_m2 / 1000 * derating * (1 - config.system_losses)
    return min(max(power, 0.0), config.inverter_limit_kw)


class BatteryModel:
    def __init__(self, config: Battery):
        self._config = config
        self.soc_percent = config.initial_soc_percent
        self.soh_percent = config.soh_percent

    @property
    def usable_kwh(self) -> float:
        return self._config.capacity_kwh * self.soh_percent / 100

    def limit_power(self, requested_kw: float, hours: float) -> float:
        """Clamp a request to the power limits and to the energy left in the SOC range."""
        config = self._config
        if requested_kw >= 0:
            room_kwh = (config.max_soc_percent - self.soc_percent) / 100 * self.usable_kwh
            return min(
                requested_kw,
                config.max_charge_kw,
                max(room_kwh, 0.0) / (config.charge_efficiency * hours),
            )
        stored_kwh = (self.soc_percent - config.min_soc_percent) / 100 * self.usable_kwh
        return -min(
            -requested_kw,
            config.max_discharge_kw,
            max(stored_kwh, 0.0) * config.discharge_efficiency / hours,
        )

    def advance(self, power_kw: float, hours: float) -> None:
        """Apply the SOC equation from section 11.3 of the plan, then age the battery."""
        config = self._config
        if power_kw >= 0:
            delta_kwh = power_kw * hours * config.charge_efficiency
        else:
            delta_kwh = power_kw * hours / config.discharge_efficiency
        self.soc_percent += 100 * delta_kwh / self.usable_kwh
        # Ageing by throughput: one cycle is a full charge plus a full discharge.
        cycles = abs(delta_kwh) / (2 * self._config.capacity_kwh)
        self.soh_percent = max(
            1.0, self.soh_percent - cycles * self._config.soh_loss_per_cycle_percent
        )

    def voltage_v(self) -> float:
        """Linear from 95% to 105% of the nominal voltage."""
        return self._config.nominal_voltage_v * (0.95 + 0.10 * self.soc_percent / 100)

    def temperature_c(self, ambient_c: float, power_kw: float) -> float:
        """Up to 8 °C above ambient at full power, without thermal inertia."""
        peak = max(self._config.max_charge_kw, self._config.max_discharge_kw)
        return ambient_c + (8 * abs(power_kw) / peak if peak else 0.0)
