import type { Asset, AssetState } from "@aton/api/schemas"
import { kw } from "@/_lib/shared/format.ts"
import type { Status } from "@/_lib/assets/state.ts"

export type Entity = "solar" | "grid" | "battery" | "load"

/** Equipamentos que medem uma fonte, sem contar a mesma energia duas vezes. */
export function sourcesOf<T extends Pick<Asset, "type">>(
    entity: Entity,
    assets: T[],
): T[] {
    const type = SOURCES[entity].find((type) =>
        assets.some((asset) => asset.type === type),
    )
    return assets.filter((asset) => asset.type === type)
}

export interface EntityFlow {
    /** null: falta dado, e uma soma parcial pareceria completa. */
    power: number | null
    status: Status
}

/**
 * Tipos que medem cada fonte, em ordem de preferência. Um inversor já inclui os painéis
 * ligados a ele, e a conexão, o que o medidor vê: somar os dois contaria em dobro.
 */
const SOURCES: Record<Entity, Asset["type"][]> = {
    solar: ["SOLAR_INVERTER", "SOLAR_ARRAY"],
    grid: ["GRID_CONNECTION", "SMART_METER"],
    battery: ["BATTERY_SYSTEM"],
    load: ["ENERGY_LOAD"],
}

/** Potência de cada fonte. As que a instalação não tem ficam de fora. */
export function flows(
    states: AssetState[],
): Partial<Record<Entity, EntityFlow>> {
    const result: Partial<Record<Entity, EntityFlow>> = {}
    for (const entity of Object.keys(SOURCES) as Entity[]) {
        const sources = sourcesOf(entity, states)
        if (sources.length === 0) continue
        const powers = sources.map((state) => state.measurements?.power_kw)
        const known = powers.filter((power) => typeof power === "number")
        const complete = known.length === powers.length
        result[entity] = {
            power: complete ? known.reduce((sum, power) => sum + power) : null,
            status: !complete
                ? "unavailable"
                : sources.some(({ status }) => status === "stale")
                  ? "stale"
                  : "current",
        }
    }
    return result
}

/** Abaixo disto, a potência aparece como 0,00 e não tem sentido. */
export const IDLE_KW = 0.005

/** +1: entra na instalação; -1: sai dela; 0: parado. */
export function direction(entity: Entity, power: number): 1 | 0 | -1 {
    if (Math.abs(power) < IDLE_KW) return 0
    // Bateria carregando e consumo tiram energia da instalação.
    const inward = entity === "solar" || entity === "grid" ? power : -power
    return inward > 0 ? 1 : -1
}

const WORDS: Record<Entity, { in: string; out: string; idle: string }> = {
    solar: { in: "Gerando", out: "Consumindo", idle: "Sem geração" },
    grid: { in: "Importando", out: "Exportando", idle: "Sem troca" },
    battery: { in: "Descarregando", out: "Carregando", idle: "Em repouso" },
    load: { in: "Devolvendo", out: "Consumindo", idle: "Sem consumo" },
}

export function action(entity: Entity, power: number): string {
    const way = direction(entity, power)
    return WORDS[entity][way > 0 ? "in" : way < 0 ? "out" : "idle"]
}

export const magnitude = (power: number) => kw(Math.abs(power))

/** Uma frase por fonte, para quem não vê o diagrama. */
export function sentence(entity: Entity, { power, status }: EntityFlow) {
    if (power === null) return "Sem dados"
    const text =
        direction(entity, power) === 0
            ? action(entity, power)
            : `${action(entity, power)} ${magnitude(power)}`
    return status === "stale" ? `${text}, dado atrasado` : text
}
