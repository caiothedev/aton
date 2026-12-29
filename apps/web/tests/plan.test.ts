import type { PlanForecast, PlanSummary } from "@aton/api/schemas"
import { describe, expect, test } from "vitest"
import {
    forecastText,
    money,
    planSteps,
    problems,
    reasonText,
    savingText,
} from "@/_lib/energy/plan.ts"
import { auditAction, auditChanges } from "@/_lib/organization/audit.ts"

/** O Intl separa a moeda do valor com um espaço que não quebra. */
const plain = (text: string) => text.replaceAll("\u00a0", " ")

describe("planos de energia", () => {
    const start = Date.parse("2026-12-29T12:00:00Z")
    const interval = (n: number, reason: string, battery_kw: number) => ({
        starts_at: new Date(start + n * 15 * 60_000).toISOString(),
        reason,
        battery_kw,
        soc_percent: 50 + n,
    })

    test("intervalos seguidos com o mesmo motivo viram uma etapa", () => {
        expect(
            planSteps([
                interval(0, "store_solar", 2),
                interval(1, "store_solar", 1),
                interval(2, "save_energy", 0),
                interval(3, "cover_load", -4),
                interval(4, "store_solar", 2),
            ]),
        ).toEqual([
            {
                from: start,
                to: start + 30 * 60_000,
                reason: "store_solar",
                battery_kwh: 0.75,
                soc_percent: 51,
            },
            expect.objectContaining({ reason: "save_energy", battery_kwh: 0 }),
            expect.objectContaining({ reason: "cover_load", battery_kwh: 1 }),
            expect.objectContaining({ reason: "store_solar", soc_percent: 54 }),
        ])
        expect(planSteps([])).toEqual([])
    })

    test("a economia é dita em relação à referência", () => {
        const costs = (plan: number, baseline: number) =>
            ({
                costs: { plan: { total: plan }, baseline: { total: baseline } },
                currency: "BRL",
            }) as PlanSummary
        expect(plain(savingText(costs(1, 3.5)))).toBe(
            "R$ 2,50 a menos que o autoconsumo",
        )
        // Dois custos negativos: o plano rende mais.
        expect(plain(savingText(costs(-3, -1)))).toMatch(/^R\$ 2,00 a menos/)
        expect(savingText(costs(1, 1.001))).toMatch(/custa o mesmo/)
        expect(plain(money(-0.001, "BRL"))).toBe("R$ 0,00")
        expect(plain(money(-2, "BRL"))).toBe("-R$ 2,00")
    })

    test("códigos que a tela não conhece aparecem, em vez de sumir", () => {
        const found = problems({
            checked_at: "2026-12-29T12:00:00Z",
            problems: ["no_tariff", "algo_novo"],
        })
        expect(found[0]).toMatchObject({ place: "settings" })
        expect(found[1]).toEqual({ code: "algo_novo", text: "algo_novo" })
        expect(reasonText("algo_novo").why).toBe("algo_novo")
    })

    test("a previsão diz a origem e o erro medido", () => {
        const forecast: PlanForecast = {
            asset_ids: ["solar_001"],
            model: "persistence",
            history_days: 1,
            tested_days: 0,
            scores: {},
            energy_kwh: 32,
        }
        expect(forecastText(forecast)).toMatch(
            /^32,00 kWh .* último dia\. Ainda não há dias suficientes/,
        )
        expect(
            forecastText({
                ...forecast,
                tested_days: 6,
                scores: { persistence: { mae_kw: 0.1234, rmse_kw: 0.2 } },
            }),
        ).toMatch(/0,123 kW em 6 dias de teste/)
    })

    test("a decisão aparece na auditoria", () => {
        const event = {
            id: "1",
            occurred_at: "2026-12-29T12:00:00Z",
            user_id: null,
            request_id: null,
            action: "plan.updated",
            target: "x",
            changes: { status: { before: "proposed", after: "approved" } },
        }
        expect(auditAction(event)).toBe("Plano de energia aprovado")
        expect(auditChanges(event)).toEqual([
            "Estado: de Proposto para Aprovado",
        ])
    })
})
