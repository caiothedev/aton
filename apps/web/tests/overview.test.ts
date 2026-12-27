import type { Alert, AssetState } from "@aton/api/schemas"
import { describe, expect, test } from "vitest"
import { alertStatus, alertText, pending } from "@/_lib/monitoring/alerts.ts"
import { direction, flows, sentence } from "@/_lib/monitoring/flow.ts"

const source = (
    type: AssetState["type"],
    power_kw: number | null,
    status: AssetState["status"] = "current",
) =>
    ({
        type,
        status,
        measurements: power_kw === null ? null : { power_kw },
    }) as AssetState

describe("fluxo de energia", () => {
    test("soma os equipamentos sem contar a mesma energia duas vezes", () => {
        expect(
            flows([
                source("SOLAR_INVERTER", 2),
                source("SOLAR_INVERTER", 1.5),
                source("SOLAR_ARRAY", 3.6),
                source("GRID_CONNECTION", -1),
                source("SMART_METER", -1),
            ]),
        ).toEqual({
            solar: { power: 3.5, status: "current" },
            grid: { power: -1, status: "current" },
        })
    })

    test("uma soma incompleta não aparece como total", () => {
        const { battery, load } = flows([
            source("BATTERY_SYSTEM", 1),
            source("BATTERY_SYSTEM", null, "unavailable"),
            source("ENERGY_LOAD", 1),
            source("ENERGY_LOAD", 1, "stale"),
        ])
        expect(battery).toEqual({ power: null, status: "unavailable" })
        expect(load).toEqual({ power: 2, status: "stale" })
        expect(sentence("battery", battery!)).toBe("Sem dados")
        expect(sentence("load", load!)).toBe(
            "Consumindo 2,00 kW, dado atrasado",
        )
    })

    test("a seta segue a convenção de sinal de cada fonte", () => {
        expect(direction("grid", 1)).toBe(1)
        expect(direction("grid", -1)).toBe(-1)
        // Positiva carregando: a energia vai da instalação para a bateria.
        expect(direction("battery", 1)).toBe(-1)
        expect(direction("battery", -1)).toBe(1)
        expect(direction("load", 1)).toBe(-1)
        expect(direction("solar", 0.004)).toBe(0)
    })
})

describe("alertas", () => {
    const alert = (changes: Partial<Alert>) =>
        ({
            severity: "warning",
            opened_at: "2026-01-01T00:00:00Z",
            acknowledged_at: null,
            resolved_at: null,
            details: {},
            ...changes,
        }) as Alert

    test("os graves vêm antes, e um crítico resolvido espera alguém vê-lo", () => {
        const at = "2026-01-02T00:00:00Z"
        const list = [
            alert({ id: "antigo" }),
            alert({ id: "novo", opened_at: at }),
            alert({ id: "resolvido", resolved_at: at }),
            alert({ id: "crítico", severity: "critical", resolved_at: at }),
            alert({
                id: "visto",
                severity: "critical",
                resolved_at: at,
                acknowledged_at: at,
            }),
        ]
        expect(pending(list).map(({ id }) => id)).toEqual([
            "crítico",
            "novo",
            "antigo",
        ])
        expect(alertStatus(list[3]!)).toBe("Resolvido, não reconhecido")
    })

    test("o texto diz o valor e o limite", () => {
        const text = (rule: string, details: Alert["details"]) =>
            alertText(alert({ rule, details }))
        expect(
            text("soc_out_of_range", { soc_percent: 5, min_soc_percent: 10 }),
        ).toBe("Estado de carga (SOC) em 5,0%, abaixo do mínimo de 10,0%")
        expect(
            text("temperature_out_of_range", {
                temperature_c: 61.25,
                min_temperature_c: 0,
                max_temperature_c: 45,
            }),
        ).toMatch(/^Temperatura em 61,3 °C, acima do máximo de 45,0 °C$/)
        expect(text("invalid_readings", { reason: "contract_violation" })).toBe(
            "Leituras descartadas, fora do formato ou da faixa aceita",
        )
        expect(text("regra_nova", {})).toBe("regra_nova")
    })
})
