import type { Aggregate, Asset, Reading, Site } from "@aton/api/schemas"
import { sourcesOf, type Entity } from "@/_lib/monitoring/flow.ts"
import {
    parsePeriod,
    type Period,
    type PeriodKind,
} from "@/_lib/energy/period.ts"
import {
    energyBuckets,
    fillBuckets,
    hourlyPoints,
    readingPoints,
    sumPoints,
    type Bucket,
    type Granularity,
    type Point,
} from "@/_lib/energy/series.ts"
import { api } from "./api.ts"

export interface EnergyPageProps {
    params: Promise<{ organization_id: string; site_id: string }>
    searchParams: Promise<{ period?: string; date?: string }>
}

export interface EnergyContext {
    site: Site
    period: Period
    now: number
    sources: Record<Entity, Asset[]>
    /** Última leitura de cada equipamento. */
    last: Map<string, string | null>
}

/** O que toda página de energia precisa saber antes de buscar as séries. */
export async function openPage(
    props: EnergyPageProps,
    allowed: PeriodKind[],
): Promise<EnergyContext> {
    const [{ organization_id, site_id }, search] = await Promise.all([
        props.params,
        props.searchParams,
    ])
    const [site, assets, states] = await Promise.all([
        api.site(organization_id, site_id),
        api.assets(organization_id, site_id),
        api.states(organization_id, site_id),
    ])
    const now = Date.now()
    return {
        site,
        period: parsePeriod(search, allowed, site.timezone, now),
        now,
        sources: {
            solar: sourcesOf("solar", assets),
            grid: sourcesOf("grid", assets),
            battery: sourcesOf("battery", assets),
            load: sourcesOf("load", assets),
        },
        last: new Map(
            states.map(({ asset_id, occurred_at }) => [asset_id, occurred_at]),
        ),
    }
}

/** Um dia com uma leitura a cada 30 s cabe; mais que isto pesaria na página. */
const MAX_PAGES = 3
const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS

type ReadingField = keyof Reading["measurements"]
type AggregateField = keyof Aggregate["measurements"]

export interface Lines {
    hourly: boolean
    /** Uma medida de cada equipamento, na ordem recebida. */
    each: (reading: ReadingField, average: AggregateField) => Point[][]
    /** Potência somada. */
    power: Point[]
}

/** As linhas de um período: leituras em um dia, médias por hora nos maiores. */
export async function loadLines(
    assets: Asset[],
    { kind, from, to }: Period,
): Promise<Lines | null> {
    if (kind === "year") return null
    if (kind === "day") {
        const all = await Promise.all(
            assets.map((asset) => api.readings(asset, from, to, MAX_PAGES)),
        )
        const complete = all.filter((readings) => readings !== null)
        if (complete.length === all.length) {
            const gaps = assets.map(
                ({ stale_after_seconds }) => stale_after_seconds * 1000,
            )
            const each: Lines["each"] = (field) =>
                complete.map((readings, index) =>
                    readingPoints(readings, field, gaps[index] ?? 0),
                )
            // Quem não está atrasado tem ao menos uma leitura em cada intervalo.
            const step = Math.min(Math.max(MINUTE_MS, ...gaps), 15 * MINUTE_MS)
            return {
                hourly: false,
                each,
                power: sumPoints(each("power_kw", "power_avg_kw"), step),
            }
        }
    }
    const all = await Promise.all(
        assets.map((asset) => api.aggregates(asset, from, to, "hour")),
    )
    const each: Lines["each"] = (_, field) =>
        all.map((items) => hourlyPoints(items, field))
    return {
        hourly: true,
        each,
        power: sumPoints(each("power_kw", "power_avg_kw"), HOUR_MS),
    }
}

export interface EnergySource {
    assets: Asset[]
    field: AggregateField
}

export interface Bars {
    buckets: Bucket[]
    past: number
    granularity: Granularity
}

/** Energia por hora em um dia, por mês em um ano e por dia no resto. */
export async function loadBars(
    { site, period, now }: EnergyContext,
    sources: EnergySource[],
): Promise<Bars> {
    const { kind, from, to } = period
    const granularity =
        kind === "day" ? "hour" : kind === "year" ? "month" : "day"
    const loaded = await Promise.all(
        sources.flatMap(({ assets, field }, series) =>
            assets.map(async (asset) => ({
                items: await api.aggregates(
                    asset,
                    from,
                    to,
                    granularity === "hour" ? "hour" : "day",
                ),
                field,
                series,
            })),
        ),
    )
    const buckets = fillBuckets(
        energyBuckets(
            loaded,
            sources.length,
            granularity === "month" ? site.timezone : undefined,
        ),
        period,
        granularity,
        site.timezone,
    )
    return {
        buckets,
        // O primeiro período sempre já começou.
        past: Math.max(1, buckets.filter(({ at }) => at <= now).length),
        granularity,
    }
}
