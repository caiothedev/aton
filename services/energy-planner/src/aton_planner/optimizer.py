"""Battery schedule of least cost, and the self-consumption strategy it is compared to.

Battery power is positive while charging, and grid power while importing. Both
strategies see the same forecast, prices and limits.
"""

from collections.abc import Sequence
from dataclasses import dataclass

from ortools.linear_solver import pywraplp

from aton_planner.problems import Problem, UnplannableError

TOLERANCE_KW = 1e-3
TOLERANCE_KWH = 1e-3
TIME_LIMIT_MS = 20_000
EARLINESS = 1e-5
"""Per kW and interval, in currency. Too small to change a decision; among plans of equal
cost, it picks the one that uses the battery less and acts first."""


@dataclass(frozen=True)
class Battery:
    usable_kwh: float
    """Capacity that is left at the current state of health."""
    soc_percent: float
    min_soc_percent: float
    max_soc_percent: float
    max_charge_kw: float
    max_discharge_kw: float
    charge_efficiency: float
    discharge_efficiency: float
    wear_cost_per_kwh: float
    """For each kWh discharged."""

    def kwh(self, soc_percent: float) -> float:
        return soc_percent / 100 * self.usable_kwh


@dataclass(frozen=True)
class Site:
    hours: float
    """Length of each interval."""
    solar_kw: Sequence[float]
    load_kw: Sequence[float]
    buy: Sequence[float]
    sell: Sequence[float]
    import_limit_kw: float
    export_limit_kw: float
    battery: Battery

    @property
    def stored_price(self) -> float:
        """Value of a stored kWh at the end: what it saves at the lowest purchase price.

        Without it, every plan would end with an empty battery.
        """
        return min(self.buy) * self.battery.discharge_efficiency


@dataclass(frozen=True)
class Step:
    battery_kw: float
    grid_kw: float
    soc_percent: float
    """At the end of the interval."""
    curtailed_kw: float
    """Solar power that is neither used, stored nor exported."""
    unserved_kw: float = 0.0


@dataclass(frozen=True)
class Cost:
    energy: float
    """Purchases minus sales."""
    wear: float
    stored: float
    """Value of the energy the battery gained, negative if it lost some."""

    @property
    def total(self) -> float:
        return self.energy + self.wear - self.stored


def cost(site: Site, steps: Sequence[Step]) -> Cost:
    battery = site.battery
    energy = wear = 0.0
    for step, buy, sell in zip(steps, site.buy, site.sell, strict=True):
        energy += site.hours * (max(step.grid_kw, 0) * buy - max(-step.grid_kw, 0) * sell)
        wear += site.hours * max(-step.battery_kw, 0) * battery.wear_cost_per_kwh
    gained_kwh = battery.kwh(steps[-1].soc_percent - battery.soc_percent)
    return Cost(energy, wear, gained_kwh * site.stored_price)


def self_consumption(site: Site) -> list[Step]:
    """Store the solar surplus and cover the deficit, ignoring prices, as the simulator does."""
    battery = site.battery
    low, high = battery.kwh(battery.min_soc_percent), battery.kwh(battery.max_soc_percent)
    stored = battery.kwh(battery.soc_percent)
    steps = []
    for solar, load in zip(site.solar_kw, site.load_kw, strict=True):
        if solar >= load:
            room = max(high - stored, 0) / (battery.charge_efficiency * site.hours)
            power = min(solar - load, battery.max_charge_kw, room)
            stored += power * site.hours * battery.charge_efficiency
        else:
            available = max(stored - low, 0) * battery.discharge_efficiency / site.hours
            power = -min(load - solar, battery.max_discharge_kw, available)
            stored += power * site.hours / battery.discharge_efficiency
        needed = load + power - solar
        grid = min(max(needed, -site.export_limit_kw), site.import_limit_kw)
        steps.append(
            Step(
                battery_kw=power,
                grid_kw=grid,
                soc_percent=100 * stored / battery.usable_kwh,
                curtailed_kw=max(grid - needed, 0.0),
                unserved_kw=max(needed - grid, 0.0),
            )
        )
    return steps


def optimize(site: Site) -> list[Step]:
    """Least-cost schedule. Raises UnplannableError without a proven optimum."""
    solver = pywraplp.Solver.CreateSolver("SCIP")
    if solver is None:
        raise RuntimeError("this OR-Tools build has no SCIP")
    solver.SetTimeLimit(TIME_LIMIT_MS)
    battery, hours = site.battery, site.hours
    low, high = battery.kwh(battery.min_soc_percent), battery.kwh(battery.max_soc_percent)
    objective = solver.Objective()
    objective.SetMinimization()
    variables = []
    stored = None
    for index, (solar, load) in enumerate(zip(site.solar_kw, site.load_kw, strict=True)):
        charge = solver.NumVar(0, battery.max_charge_kw, "")
        discharge = solver.NumVar(0, battery.max_discharge_kw, "")
        bought = solver.NumVar(0, site.import_limit_kw, "")
        sold = solver.NumVar(0, site.export_limit_kw, "")
        used = solver.NumVar(0, solar, "")
        after = solver.NumVar(low, high, "")
        charging, buying = solver.BoolVar(""), solver.BoolVar("")

        solver.Add(used + bought + discharge == load + sold + charge)
        before = battery.kwh(battery.soc_percent) if stored is None else stored
        solver.Add(
            after
            == before
            + hours * battery.charge_efficiency * charge
            - hours / battery.discharge_efficiency * discharge
        )
        solver.Add(charge <= battery.max_charge_kw * charging)
        solver.Add(discharge <= battery.max_discharge_kw * (1 - charging))
        solver.Add(bought <= site.import_limit_kw * buying)
        solver.Add(sold <= site.export_limit_kw * (1 - buying))

        objective.SetCoefficient(bought, hours * site.buy[index])
        objective.SetCoefficient(sold, -hours * site.sell[index])
        objective.SetCoefficient(charge, EARLINESS * (index + 1) / len(site.buy))
        objective.SetCoefficient(
            discharge,
            hours * battery.wear_cost_per_kwh + EARLINESS * (index + 1) / len(site.buy),
        )
        variables.append((charge, discharge, bought, sold, used, after))
        stored = after
    objective.SetCoefficient(stored, -site.stored_price)

    if solver.Solve() != pywraplp.Solver.OPTIMAL:
        raise UnplannableError(Problem.NO_SOLUTION)
    return [
        Step(
            battery_kw=charge.solution_value() - discharge.solution_value(),
            grid_kw=bought.solution_value() - sold.solution_value(),
            soc_percent=100 * after.solution_value() / battery.usable_kwh,
            curtailed_kw=max(solar - used.solution_value(), 0.0),
        )
        for (charge, discharge, bought, sold, used, after), solar in zip(
            variables, site.solar_kw, strict=True
        )
    ]


def constraints(site: Site, step: Step) -> list[str]:
    """Limits the step reaches."""
    battery = site.battery
    stored = battery.kwh(step.soc_percent)
    reached = {
        "min_soc": stored <= battery.kwh(battery.min_soc_percent) + TOLERANCE_KWH,
        "max_soc": stored >= battery.kwh(battery.max_soc_percent) - TOLERANCE_KWH,
        "max_charge": 0 < battery.max_charge_kw <= step.battery_kw + TOLERANCE_KW,
        "max_discharge": 0 < battery.max_discharge_kw <= -step.battery_kw + TOLERANCE_KW,
        "import_limit": 0 < site.import_limit_kw <= step.grid_kw + TOLERANCE_KW,
        "export_limit": step.curtailed_kw > TOLERANCE_KW
        or 0 < site.export_limit_kw <= -step.grid_kw + TOLERANCE_KW,
    }
    return [name for name, active in reached.items() if active]


def reason(site: Site, index: int, step: Step, soc_before: float) -> str:
    """Why the battery does this. The dashboard explains each code."""
    battery = site.battery
    surplus = site.solar_kw[index] - site.load_kw[index]
    if step.battery_kw > TOLERANCE_KW:
        return "store_grid" if step.grid_kw > TOLERANCE_KW else "store_solar"
    if step.battery_kw < -TOLERANCE_KW:
        return "sell_stored" if step.grid_kw < -TOLERANCE_KW else "cover_load"
    if surplus > TOLERANCE_KW:
        full = battery.kwh(battery.max_soc_percent - soc_before) <= TOLERANCE_KWH
        return "battery_full" if full else "sell_solar"
    if surplus < -TOLERANCE_KW:
        empty = battery.kwh(soc_before - battery.min_soc_percent) <= TOLERANCE_KWH
        return "battery_empty" if empty else "save_energy"
    return "balanced"
