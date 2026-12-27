import { expect, test } from "vitest"
import { elapsed, kw, percent, siteTime } from "@/_lib/shared/format.ts"
import {
    describe as activity,
    freshnessText,
    statusAt,
} from "@/_lib/assets/state.ts"

const now = Date.parse("2026-01-15T17:02:00Z")
const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString()

test("números em português, com unidade e casas fixas", () => {
    expect(kw(1234.5)).toBe("1.234,50 kW")
    expect(percent(78.46)).toBe("78,5%")
    expect(siteTime(now, "America/Sao_Paulo")).toBe("14:02 (BRT)")
    expect([5, 65, 7200].map((seconds) => elapsed(seconds * 1000))).toEqual([
        "há 5 s",
        "há 1 min",
        "há 2 h",
    ])
    // O relógio do equipamento pode estar um pouco adiantado.
    expect(elapsed(-3_000)).toBe("há 0 s")
})

test("a atualidade muda sozinha com o tempo", () => {
    expect(statusAt(null, 300, now)).toBe("unavailable")
    expect(statusAt(ago(300), 300, now)).toBe("current")
    expect(statusAt(ago(301), 300, now)).toBe("stale")
    const text = (status: "current" | "stale", seconds: number) =>
        freshnessText(status, ago(seconds), "America/Sao_Paulo", now)
    expect(text("current", 3)).toBe("Atualizado há 3 s")
    expect(text("stale", 720)).toBe("Última leitura há 12 min")
    expect(text("stale", 2 * 86_400)).toBe(
        "Última leitura em 13/01/2026, 14:02 (BRT)",
    )
    expect(freshnessText("unavailable", null, "UTC", now)).toBe(
        "Nenhuma leitura recebida",
    )
})

test("o sentido da potência vai em palavras, e a falta de dado não vira zero", () => {
    const battery = (power_kw: number | null) =>
        activity({
            type: "BATTERY_SYSTEM",
            measurements: { power_kw, soc_percent: 78.5 },
        })
    expect(battery(2.1)).toBe("78,5% · Carregando a 2,10 kW")
    expect(battery(-0.64)).toBe("78,5% · Descarregando 0,64 kW")
    expect(battery(0)).toBe("78,5% · Em repouso")
    expect(battery(null)).toBeNull()
    expect(activity({ type: "ENERGY_LOAD", measurements: null })).toBeNull()
    const grid = (power_kw: number) =>
        activity({ type: "SMART_METER", measurements: { power_kw } })
    expect([grid(1.2), grid(-1.2)]).toEqual([
        "Importando 1,20 kW",
        "Exportando 1,20 kW",
    ])
})
