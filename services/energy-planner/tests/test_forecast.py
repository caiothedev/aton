from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from aton_planner.forecast import forecast, hourly_mean, percentile, persistence, whole_days

ZONE = ZoneInfo("America/Sao_Paulo")
NOW = datetime(2026, 12, 20, 15, tzinfo=UTC)


def flat(value: float) -> dict[int, float]:
    return dict.fromkeys(range(24), value)


def history(days: int) -> dict[datetime, float]:
    """The value is the local hour, so a misplaced hour shows up."""
    hours = [NOW - timedelta(hours=n) for n in range(1, 24 * days + 1)]
    return {hour: float(hour.astimezone(ZONE).hour) for hour in hours}


def test_days_follow_the_local_hour_and_end_at_the_current_one() -> None:
    days = whole_days(history(2), NOW, ZONE)
    assert days == [{hour: float(hour) for hour in range(24)}] * 2


def test_a_day_with_a_missing_hour_is_left_out() -> None:
    known = history(3)
    del known[NOW - timedelta(hours=30)]
    assert len(whole_days(known, NOW, ZONE)) == 2


def test_the_day_the_clock_changes_does_not_break_the_forecast() -> None:
    zone = ZoneInfo("America/New_York")
    now = datetime(2026, 3, 9, 5, tzinfo=UTC)  # The clock skipped 02:00 on the 8th.
    known = {now - timedelta(hours=n): 1.0 for n in range(1, 49)}
    days = whole_days(known, now, zone)
    assert 2 not in days[0]
    assert set(forecast(days).values) == set(range(24))


def test_models_match_values_worked_out_by_hand() -> None:
    days = [flat(1), flat(2), flat(6)]
    assert persistence(days, 5) == 1
    assert hourly_mean(days, 5) == 3
    assert hourly_mean([flat(n) for n in range(9)], 5) == 3  # Only the first seven.


def test_percentile_interpolates() -> None:
    assert percentile([4, 1, 3, 2, 5], 0.5) == 3
    assert percentile([0, 10], 0.1) == pytest.approx(1)
    assert percentile([7], 0.9) == 7


def test_a_single_day_uses_the_reference_without_a_range() -> None:
    result = forecast([flat(2)])
    assert (result.model, result.scores, result.low) == ("persistence", {}, None)
    assert result.values == flat(2)


def test_the_mean_needs_three_days() -> None:
    assert "hourly_mean_7d" not in forecast([flat(1), flat(3)]).scores
    assert "hourly_mean_7d" in forecast([flat(1), flat(3), flat(1)]).scores


def test_the_smallest_backtest_error_wins() -> None:
    alternating = [flat(1 + n % 2) for n in range(14)]
    result = forecast(alternating)
    assert result.model == "hourly_mean_7d"
    assert result.scores["persistence"].mae_kw == 1
    assert result.scores["hourly_mean_7d"].mae_kw == pytest.approx(0.5, abs=0.08)
    assert result.tested_days == 7

    # Growing by one every day, yesterday is closer than the week's mean.
    growing = [flat(14 - n) for n in range(14)]
    assert forecast(growing).model == "persistence"


def test_the_backtest_does_not_see_the_day_it_tests() -> None:
    result = forecast([flat(9), flat(1), flat(1)])
    # Forecasting the latest day from the others misses by 8 in both models.
    assert result.scores["persistence"].mae_kw == 4
    assert result.scores["hourly_mean_7d"].mae_kw == 4


def test_the_range_holds_the_forecast_and_is_never_negative() -> None:
    night_and_day = [{h: 0.0 if h < 8 else float(n % 3) for h in range(24)} for n in range(8)]
    result = forecast(night_and_day)
    assert result.low is not None and result.high is not None
    for hour, value in result.values.items():
        assert 0 <= result.low[hour] <= value <= result.high[hour]
    # At night there is no error, so there is no uncertainty either.
    assert result.low[3] == result.high[3] == 0
    assert result.high[12] > result.low[12]
