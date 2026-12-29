from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from aton_planner.problems import Problem, UnplannableError
from aton_planner.tariff import Period, Tariff, prices

ZONE = ZoneInfo("America/Sao_Paulo")
WEEKDAYS = frozenset(range(1, 6))
PEAK = Period(WEEKDAYS, "18:00", "21:00", 1.2)
WHITE = Tariff(date(2026, 1, 1), "BRL", 0.75, 0.4, (PEAK,))


def local(day: int, hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 12, day, hour, minute, tzinfo=ZONE).astimezone(UTC)


def test_periods_follow_the_local_time_and_weekday() -> None:
    monday, sunday = 21, 20
    starts = [local(monday, 17, 45), local(monday, 18), local(monday, 20, 45), local(monday, 21)]
    assert prices([WHITE], starts, 15, ZONE).buy == pytest.approx([0.75, 1.2, 1.2, 0.75])
    assert prices([WHITE], [local(sunday, 19)], 15, ZONE).buy == pytest.approx([0.75])


def test_a_change_inside_an_interval_uses_the_mean() -> None:
    tariff = Tariff(date(2026, 1, 1), "BRL", 1, 0, (Period(WEEKDAYS, "18:05", "24:00", 4),))
    # Five minutes at 1 and ten at 4.
    assert prices([tariff], [local(21, 18)], 15, ZONE).buy == pytest.approx([3])
    assert prices([tariff], [local(21, 23, 45)], 15, ZONE).buy == pytest.approx([4])


def test_the_latest_tariff_that_started_applies() -> None:
    new = Tariff(date(2026, 12, 22), "BRL", 2, 1)
    starts = [local(21, 23, 45), local(22, 0)]
    result = prices([new, WHITE], starts, 15, ZONE)
    assert result.buy == pytest.approx([0.75, 2])
    assert result.sell == pytest.approx([0.4, 1])


def test_missing_and_mixed_tariffs_are_explained() -> None:
    future = Tariff(date(2027, 1, 1), "BRL", 1, 0)
    with pytest.raises(UnplannableError) as missing:
        prices([future], [local(21, 12)], 15, ZONE)
    assert missing.value.problems == [Problem.NO_TARIFF]
    dollars = Tariff(date(2026, 12, 22), "USD", 1, 0)
    with pytest.raises(UnplannableError) as mixed:
        prices([WHITE, dollars], [local(21, 12), local(21, 12) + timedelta(days=1)], 15, ZONE)
    assert mixed.value.problems == [Problem.CURRENCY_CHANGE]
