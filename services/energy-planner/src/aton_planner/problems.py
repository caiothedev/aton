"""Reasons why a site has no plan. The dashboard explains each code."""

from enum import StrEnum


class Problem(StrEnum):
    NO_TARIFF = "no_tariff"
    CURRENCY_CHANGE = "currency_change"
    NO_SOLAR = "no_solar"
    NO_LOAD = "no_load"
    NO_BATTERY = "no_battery"
    MULTIPLE_BATTERIES = "multiple_batteries"
    BATTERY_LIMITS = "battery_limits"
    BATTERY_STALE = "battery_stale"
    BATTERY_OUT_OF_RANGE = "battery_out_of_range"
    NO_GRID = "no_grid"
    GRID_LIMITS = "grid_limits"
    SOLAR_HISTORY = "solar_history"
    LOAD_HISTORY = "load_history"
    NO_SOLUTION = "no_solution"


class UnplannableError(Exception):
    """Something about the site, and not about the service, prevents a plan."""

    def __init__(self, *problems: Problem):
        super().__init__(", ".join(problems))
        self.problems = list(problems)
