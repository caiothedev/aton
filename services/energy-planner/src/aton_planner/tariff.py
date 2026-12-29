"""Energy prices at each interval of the plan."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from statistics import fmean
from zoneinfo import ZoneInfo

from aton_planner.problems import Problem, UnplannableError


@dataclass(frozen=True)
class Period:
    days: frozenset[int]
    """ISO weekdays, from 1 (Monday) to 7."""
    start_time: str
    end_time: str
    """HH:MM, not included; 24:00 is the end of the day."""
    import_price_per_kwh: float


@dataclass(frozen=True)
class Tariff:
    valid_from: date
    currency: str
    import_price_per_kwh: float
    export_price_per_kwh: float
    periods: tuple[Period, ...] = ()

    def import_price(self, local: datetime) -> float:
        # HH:MM times compare as text.
        time = local.strftime("%H:%M")
        for period in self.periods:
            if local.isoweekday() in period.days and period.start_time <= time < period.end_time:
                return period.import_price_per_kwh
        return self.import_price_per_kwh


@dataclass(frozen=True)
class Prices:
    currency: str
    buy: list[float]
    sell: list[float]


def prices(
    tariffs: Sequence[Tariff], starts: Sequence[datetime], minutes: int, timezone: ZoneInfo
) -> Prices:
    """Mean price of each interval. Prices change only at whole minutes."""
    ordered = sorted(tariffs, key=lambda tariff: tariff.valid_from, reverse=True)
    currencies = set()
    buy, sell = [], []
    for start in starts:
        paid, received = [], []
        for minute in range(minutes):
            local = (start + timedelta(minutes=minute)).astimezone(timezone)
            tariff = next((t for t in ordered if t.valid_from <= local.date()), None)
            if tariff is None:
                raise UnplannableError(Problem.NO_TARIFF)
            currencies.add(tariff.currency)
            paid.append(tariff.import_price(local))
            received.append(tariff.export_price_per_kwh)
        buy.append(fmean(paid))
        sell.append(fmean(received))
    if len(currencies) > 1:
        raise UnplannableError(Problem.CURRENCY_CHANGE)
    return Prices(currencies.pop(), buy, sell)
