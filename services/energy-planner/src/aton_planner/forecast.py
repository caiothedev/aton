"""Hourly forecasts from the site's own history, with a backtest on past days.

A day here is a block of 24 hours that ends where the next one starts, counted back
from the current hour. Only whole days are used, so that a communication failure is
never read as low generation or low consumption.
"""

import math
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from statistics import fmean
from zoneinfo import ZoneInfo

HOUR = timedelta(hours=1)
DAY = timedelta(days=1)
WINDOW_DAYS = 7
"""Days averaged by the model, and also how many are used to test it."""
HISTORY_DAYS = 2 * WINDOW_DAYS
MEAN_NEEDS_DAYS = 3

Day = Mapping[int, float]
"""Mean power of each local hour."""


def persistence(days: Sequence[Day], hour: int) -> float:
    """The same hour of the latest day."""
    return next((day[hour] for day in days if hour in day), 0.0)


def hourly_mean(days: Sequence[Day], hour: int) -> float:
    """The mean of the same hour over the latest days."""
    return fmean([day[hour] for day in days[:WINDOW_DAYS] if hour in day] or [0.0])


Model = Callable[[Sequence[Day], int], float]
MODELS: dict[str, tuple[Model, int]] = {
    "persistence": (persistence, 1),
    "hourly_mean_7d": (hourly_mean, MEAN_NEEDS_DAYS),
}


@dataclass(frozen=True)
class Score:
    mae_kw: float
    rmse_kw: float


@dataclass(frozen=True)
class Forecast:
    model: str
    days: int
    """Whole days of history available."""
    tested_days: int
    scores: dict[str, Score]
    """Backtest error of each model that could be used; empty without a day to test on."""
    values: dict[int, float]
    low: dict[int, float] | None
    high: dict[int, float] | None

    def at(self, local: datetime) -> tuple[float, float | None, float | None]:
        """Power and its uncertainty range at a local time."""
        hour = local.hour
        return (
            self.values[hour],
            None if self.low is None else self.low[hour],
            None if self.high is None else self.high[hour],
        )


def whole_days(
    history: Mapping[datetime, float], current_hour: datetime, timezone: ZoneInfo
) -> list[Day]:
    """Split hourly means, keyed by the start of the hour, into days, latest first."""
    days: list[Day] = []
    for back in range(1, HISTORY_DAYS + 1):
        start = current_hour - back * DAY
        hours = [start + n * HOUR for n in range(24)]
        if all(hour in history for hour in hours):
            # On the days when the clock changes, one hour repeats or is missing.
            days.append({hour.astimezone(timezone).hour: history[hour] for hour in hours})
    return days


def percentile(values: Sequence[float], fraction: float) -> float:
    """Linear interpolation between the closest ranks."""
    ordered = sorted(values)
    position = fraction * (len(ordered) - 1)
    below = math.floor(position)
    above = min(below + 1, len(ordered) - 1)
    return ordered[below] + (ordered[above] - ordered[below]) * (position - below)


def _errors(model: Model, days: Sequence[Day], tested: int) -> dict[int, list[float]]:
    """Actual minus forecast, by hour. Each day is forecast only from the ones before it."""
    errors: dict[int, list[float]] = {hour: [] for hour in range(24)}
    for index in range(tested):
        for hour, actual in days[index].items():
            errors[hour].append(actual - model(days[index + 1 :], hour))
    return errors


def forecast(days: Sequence[Day]) -> Forecast:
    """Pick the model with the smallest backtest error and apply it. Needs one day."""
    tested = min(len(days) - 1, WINDOW_DAYS)
    errors = {
        name: _errors(model, days, tested)
        for name, (model, needed) in MODELS.items()
        if len(days) >= needed
    }
    scores = {}
    if tested > 0:
        for name, by_hour in errors.items():
            flat = [error for hour in by_hour.values() for error in hour]
            scores[name] = Score(
                mae_kw=fmean(map(abs, flat)),
                rmse_kw=math.sqrt(fmean([error**2 for error in flat])),
            )
    # Without a test there is nothing to compare, and the reference stands.
    chosen = min(scores, key=lambda name: scores[name].mae_kw) if scores else "persistence"
    values = {hour: max(0.0, MODELS[chosen][0](days, hour)) for hour in range(24)}

    low = high = None
    if tested > 0:
        low, high = {}, {}
        for hour, value in values.items():
            # One error per tested day is too few; the neighbouring hours behave alike.
            near = [e for n in (-1, 0, 1) for e in errors[chosen][(hour + n) % 24]]
            low[hour] = max(0.0, value + min(0.0, percentile(near, 0.1)))
            high[hour] = value + max(0.0, percentile(near, 0.9))
    return Forecast(chosen, len(days), tested, scores, values, low, high)
