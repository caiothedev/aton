import math
import random
from dataclasses import replace

import pytest
from ortools.linear_solver import pywraplp

from aton_planner.optimizer import (
    Battery,
    Site,
    Step,
    constraints,
    cost,
    optimize,
    reason,
    self_consumption,
)
from aton_planner.problems import Problem, UnplannableError

IDEAL = Battery(
    usable_kwh=10,
    soc_percent=0,
    min_soc_percent=0,
    max_soc_percent=100,
    max_charge_kw=5,
    max_discharge_kw=5,
    charge_efficiency=1,
    discharge_efficiency=1,
    wear_cost_per_kwh=0,
)


def site(
    solar: list[float], load: list[float], buy: list[float], sell: float = 0, **changes: object
) -> Site:
    battery = replace(IDEAL, **changes)  # type: ignore[arg-type]
    return Site(1, solar, load, buy, [sell] * len(buy), 10, 10, battery)


def powers(steps: list[Step]) -> list[float]:
    return [round(step.battery_kw, 6) + 0.0 for step in steps]


def day(seed: int) -> Site:
    """A plausible random site, over 24 hours in steps of 15 minutes."""
    rng = random.Random(seed)
    peak, base = rng.uniform(1, 8), rng.uniform(0.2, 2)
    hours = [index / 4 for index in range(96)]
    return Site(
        hours=0.25,
        solar_kw=[max(0.0, peak * math.sin(math.pi * (h - 6) / 12)) for h in hours],
        load_kw=[base * rng.uniform(0.5, 2) for _ in hours],
        buy=[1.2 if 18 <= h < 21 else 0.75 for h in hours],
        sell=[rng.choice([0, 0.4, 0.75])] * 96,
        import_limit_kw=10,
        export_limit_kw=rng.choice([0, 1, 5]),
        battery=Battery(
            usable_kwh=rng.uniform(5, 15),
            soc_percent=rng.uniform(10, 95),
            min_soc_percent=10,
            max_soc_percent=95,
            max_charge_kw=3,
            max_discharge_kw=3,
            charge_efficiency=0.95,
            discharge_efficiency=0.9,
            wear_cost_per_kwh=rng.choice([0, 0.1]),
        ),
    )


def test_buys_cheap_to_use_when_it_is_expensive() -> None:
    case = site([0, 0], [0, 4], [1, 3])
    steps = optimize(case)
    assert powers(steps) == [4, -4]
    assert [step.grid_kw for step in steps] == pytest.approx([4, 0])
    assert cost(case, steps).total == pytest.approx(4)
    assert cost(case, self_consumption(case)).total == pytest.approx(12)


def test_losses_and_wear_can_make_it_not_worth_it() -> None:
    # 1 / 0.64 is more than 1.5.
    assert powers(optimize(site([0, 0], [0, 4], [1, 1.5]))) == [4, -4]
    lossy = site([0, 0], [0, 4], [1, 1.5], charge_efficiency=0.8, discharge_efficiency=0.8)
    assert powers(optimize(lossy)) == [0, 0]
    worn = site([0, 0], [0, 4], [1, 1.5], wear_cost_per_kwh=0.6)
    assert powers(optimize(worn)) == [0, 0]


def test_efficiencies_follow_the_soc_equation() -> None:
    case = site([0, 0], [0, 4], [1, 3], charge_efficiency=0.8, discharge_efficiency=0.5)
    # 4 kWh out take 8 kWh stored, which take 10 kWh in: more than the 5 kW it can charge.
    steps = optimize(case)
    assert powers(steps) == [5, -2]
    assert [step.soc_percent for step in steps] == pytest.approx([40, 0], abs=1e-4)


def test_stored_energy_has_value_at_the_end() -> None:
    # Without it, the plan would sell what is left for almost nothing.
    assert powers(optimize(site([0], [0], [1], sell=0.1, soc_percent=50))) == [0]


def test_the_reference_does_what_the_simulator_does() -> None:
    case = site([6, 0, 0], [0, 4, 4], [1, 1, 1], sell=0.5)
    steps = self_consumption(case)
    assert powers(steps) == [5, -4, -1]
    assert [step.grid_kw for step in steps] == pytest.approx([-1, 0, 3])


def test_solar_is_curtailed_when_it_has_nowhere_to_go() -> None:
    case = replace(site([8], [1], [1], soc_percent=100), export_limit_kw=2)
    case = replace(case, sell=[0.5])
    for [step] in (optimize(case), self_consumption(case)):
        assert step.battery_kw == pytest.approx(0)
        assert step.grid_kw == pytest.approx(-2)
        assert step.curtailed_kw == pytest.approx(5)
        assert "export_limit" in constraints(case, step)


def test_a_site_that_cannot_be_supplied_has_no_plan() -> None:
    case = replace(site([0], [9], [1]), import_limit_kw=3)
    with pytest.raises(UnplannableError) as failure:
        optimize(case)
    assert failure.value.problems == [Problem.NO_SOLUTION]
    assert self_consumption(case)[0].unserved_kw == pytest.approx(6)


@pytest.mark.parametrize("seed", range(6))
def test_every_plan_respects_the_physics_and_beats_the_reference(seed: int) -> None:
    case = day(seed)
    battery = case.battery
    steps = optimize(case)
    stored = battery.kwh(battery.soc_percent)
    for index, step in enumerate(steps):
        charge, discharge = max(step.battery_kw, 0), max(-step.battery_kw, 0)
        assert charge <= battery.max_charge_kw + 1e-5
        assert discharge <= battery.max_discharge_kw + 1e-5
        assert -case.export_limit_kw - 1e-5 <= step.grid_kw <= case.import_limit_kw + 1e-5
        assert 0 <= step.curtailed_kw <= case.solar_kw[index] + 1e-5
        supplied = case.solar_kw[index] - step.curtailed_kw + step.grid_kw
        assert supplied == pytest.approx(case.load_kw[index] + step.battery_kw, abs=1e-4)
        stored += case.hours * (
            charge * battery.charge_efficiency - discharge / battery.discharge_efficiency
        )
        assert battery.kwh(step.soc_percent) == pytest.approx(stored, abs=1e-3)
        assert 10 - 1e-3 <= step.soc_percent <= 95 + 1e-3
    reference = self_consumption(case)
    assert all(step.unserved_kw == 0 for step in reference)
    assert cost(case, steps).total <= cost(case, reference).total + 1e-3


@pytest.mark.parametrize("seed", range(3))
def test_the_cost_matches_a_linear_program(seed: int) -> None:
    """While buying costs at least as much as selling, the binaries change nothing."""
    case = day(seed)
    battery, hours = case.battery, case.hours
    solver = pywraplp.Solver.CreateSolver("GLOP")
    stored = battery.kwh(battery.soc_percent)
    total = 0
    for solar, load, buy, sell in zip(
        case.solar_kw, case.load_kw, case.buy, case.sell, strict=True
    ):
        charge = solver.NumVar(0, battery.max_charge_kw, "")
        discharge = solver.NumVar(0, battery.max_discharge_kw, "")
        bought = solver.NumVar(0, case.import_limit_kw, "")
        sold = solver.NumVar(0, case.export_limit_kw, "")
        used = solver.NumVar(0, solar, "")
        after = solver.NumVar(battery.kwh(10), battery.kwh(95), "")
        solver.Add(used + bought + discharge == load + sold + charge)
        solver.Add(
            after
            == stored
            + hours * battery.charge_efficiency * charge
            - hours / battery.discharge_efficiency * discharge
        )
        stored = after
        total += hours * (bought * buy - sold * sell + discharge * battery.wear_cost_per_kwh)
    solver.Minimize(total - case.stored_price * (stored - battery.kwh(battery.soc_percent)))
    assert solver.Solve() == pywraplp.Solver.OPTIMAL
    assert cost(case, optimize(case)).total == pytest.approx(solver.Objective().Value(), abs=2e-3)


@pytest.mark.parametrize(
    ("solar", "load", "battery_kw", "grid_kw", "soc", "expected"),
    [
        (5, 1, 4, 0, 50, "store_solar"),
        (0, 1, 4, 5, 50, "store_grid"),
        (0, 1, -1, 0, 50, "cover_load"),
        (0, 1, -4, -3, 50, "sell_stored"),
        (5, 1, 0, -4, 50, "sell_solar"),
        (5, 1, 0, -4, 100, "battery_full"),
        (0, 1, 0, 1, 50, "save_energy"),
        (0, 1, 0, 1, 0, "battery_empty"),
        (1, 1, 0, 0, 50, "balanced"),
    ],
)
def test_each_decision_has_a_reason(
    solar: float, load: float, battery_kw: float, grid_kw: float, soc: float, expected: str
) -> None:
    case = site([solar], [load], [1])
    assert reason(case, 0, Step(battery_kw, grid_kw, soc, 0), soc) == expected


def test_active_constraints_are_named() -> None:
    case = site([0], [0], [1])
    assert constraints(case, Step(5, 10, 100, 0)) == ["max_soc", "max_charge", "import_limit"]
    assert constraints(case, Step(-5, -10, 0, 0)) == ["min_soc", "max_discharge", "export_limit"]
    assert constraints(case, Step(1, 1, 50, 0)) == []
