import type { Asset, AssetState } from "@aton/api/schemas"
import { elapsed, kw, percent, siteDateTime } from "@/_lib/shared/format.ts"

export const ASSET_TYPES: Record<Asset["type"], string> = {
    SOLAR_ARRAY: "Painéis solares",
    SOLAR_INVERTER: "Inversor solar",
    BATTERY_SYSTEM: "Bateria",
    SMART_METER: "Medidor",
    GRID_CONNECTION: "Conexão com a rede",
    ENERGY_LOAD: "Consumo",
}

export type Status = AssetState["status"]

const DAY_MS = 24 * 3_600_000

/**
 * Recalcula a atualidade com o passar do tempo: uma página aberta não pode continuar
 * dizendo que um dado é atual.
 */
export function statusAt(
    occurredAt: string | null,
    staleAfterSeconds: number,
    now: number,
): Status {
    if (occurredAt === null) return "unavailable"
    return now - Date.parse(occurredAt) > staleAfterSeconds * 1000
        ? "stale"
        : "current"
}

export function freshnessText(
    status: Status,
    occurredAt: string | null,
    timeZone: string,
    now: number,
): string {
    if (status === "unavailable" || occurredAt === null)
        return "Nenhuma leitura recebida"
    const age = now - Date.parse(occurredAt)
    if (status === "current") return `Atualizado ${elapsed(age)}`
    return age < DAY_MS
        ? `Última leitura ${elapsed(age)}`
        : `Última leitura em ${siteDateTime(occurredAt, timeZone)}`
}

/** Abaixo disto, a potência aparece como 0,00 e não tem sentido. */
const IDLE_KW = 0.005

const flow = (
    value: number,
    positive: string,
    negative: string,
    idle: string,
) =>
    Math.abs(value) < IDLE_KW
        ? idle
        : `${value > 0 ? positive : negative} ${kw(Math.abs(value))}`

/** O que o equipamento faz, com o sentido em palavras. */
export function describe({
    type,
    measurements,
}: Pick<AssetState, "type" | "measurements">): string | null {
    const power = measurements?.power_kw
    if (typeof power !== "number") return null
    switch (type) {
        case "SOLAR_ARRAY":
        case "SOLAR_INVERTER":
            return flow(power, "Gerando", "Consumindo", "Sem geração")
        case "BATTERY_SYSTEM": {
            const action = flow(
                power,
                "Carregando a",
                "Descarregando",
                "Em repouso",
            )
            const soc = measurements?.soc_percent
            return typeof soc === "number"
                ? `${percent(soc)} · ${action}`
                : action
        }
        case "SMART_METER":
        case "GRID_CONNECTION":
            return flow(power, "Importando", "Exportando", "Sem troca")
        case "ENERGY_LOAD":
            return flow(power, "Consumindo", "Devolvendo", "Sem consumo")
    }
}
