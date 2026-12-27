import type { Aggregate, Reading } from "@aton/api/schemas"
import { addDays, local, monthStart, startOf, type Period } from "./period.ts"

/** `value` null interrompe a linha: não se sabe o que houve ali. */
export interface Point {
    at: number
    value: number | null
}

const HOUR_MS = 3_600_000
const numeric = (value: unknown) => (typeof value === "number" ? value : null)

/**
 * Leituras de um equipamento. Um intervalo maior que o prazo dele para ficar atrasado é
 * uma falha de comunicação, e a linha não o atravessa.
 */
export function readingPoints(
    readings: Pick<Reading, "occurred_at" | "measurements">[],
    field: keyof Reading["measurements"],
    maxGapMs: number,
): Point[] {
    const points: Point[] = []
    let previous: number | undefined
    for (const { occurred_at, measurements } of readings) {
        const at = Date.parse(occurred_at)
        if (previous !== undefined && at - previous > maxGapMs)
            points.push({ at: previous + 1, value: null })
        points.push({ at, value: numeric(measurements[field]) })
        previous = at
    }
    return points
}

/** Médias por hora, no meio de cada uma. Uma hora sem leitura interrompe a linha. */
export function hourlyPoints(
    items: Pick<Aggregate, "start" | "measurements">[],
    field: keyof Aggregate["measurements"],
): Point[] {
    const points: Point[] = []
    let previous: number | undefined
    for (const { start, measurements } of items) {
        const at = Date.parse(start) + HOUR_MS / 2
        if (previous !== undefined && at - previous > HOUR_MS)
            points.push({ at: previous + 1, value: null })
        points.push({ at, value: numeric(measurements[field]) })
        previous = at
    }
    return points
}

/**
 * Soma equipamentos, que leem em instantes diferentes, em intervalos fixos. Onde falta
 * algum, a soma é desconhecida: o resto pareceria o total.
 */
export function sumPoints(all: Point[][], stepMs: number): Point[] {
    const [only] = all
    if (all.length === 1 && only) return only
    const bins = all.map((points) => {
        const sums = new Map<number, { sum: number; count: number }>()
        for (const { at, value } of points) {
            if (value === null) continue
            const bin = Math.floor(at / stepMs)
            const entry = sums.get(bin) ?? { sum: 0, count: 0 }
            sums.set(bin, { sum: entry.sum + value, count: entry.count + 1 })
        }
        return sums
    })
    const keys = bins.flatMap((bin) => [...bin.keys()])
    if (keys.length === 0) return []
    const first = keys.reduce((a, b) => Math.min(a, b))
    const last = keys.reduce((a, b) => Math.max(a, b))
    const result: Point[] = []
    for (let bin = first; bin <= last; bin++) {
        const values = bins.map((entries) => entries.get(bin))
        const known = values.filter((value) => value !== undefined)
        result.push({
            at: (bin + 0.5) * stepMs,
            value:
                known.length === values.length
                    ? known.reduce((sum, v) => sum + v.sum / v.count, 0)
                    : null,
        })
    }
    return result
}

export interface Bucket {
    /** Início do período da barra. */
    at: number
    /** Uma energia por série; null quando não se sabe. */
    values: (number | null)[]
    /** Alguma parte é desconhecida, e o que aparece é o mínimo. */
    partial: boolean
}

export interface Source {
    items: Pick<Aggregate, "start" | "measurements">[]
    field: keyof Aggregate["measurements"]
    /** Em qual série entra. */
    series: number
}

/** Junta a energia de vários equipamentos por hora, dia ou, com `month`, mês. */
export function energyBuckets(
    sources: Source[],
    series: number,
    month?: string,
): Bucket[] {
    const buckets = new Map<number, Bucket>()
    for (const { items, field, series: index } of sources)
        for (const { start, measurements } of items) {
            const instant = Date.parse(start)
            const at = month
                ? Date.parse(monthStart(local(instant, month).date))
                : instant
            let bucket = buckets.get(at)
            if (!bucket) {
                bucket = {
                    at,
                    values: Array<number | null>(series).fill(null),
                    partial: false,
                }
                buckets.set(at, bucket)
            }
            const value = numeric(measurements[field])
            if (value === null) bucket.partial = true
            else bucket.values[index] = (bucket.values[index] ?? 0) + value
        }
    return [...buckets.values()].sort((a, b) => a.at - b.at)
}

export interface Total {
    /** null quando nada se sabe. */
    value: number | null
    partial: boolean
}

export function total(buckets: Bucket[], index: number): Total {
    const known = buckets
        .map(({ values }) => values[index] ?? null)
        .filter((value) => value !== null)
    return {
        value:
            known.length > 0 ? known.reduce((sum, value) => sum + value) : null,
        partial: buckets.some(({ partial }) => partial),
    }
}

export function extreme(points: Point[], pick: "max" | "min"): Point | null {
    let best: { at: number; value: number } | null = null
    for (const { at, value } of points)
        if (
            value !== null &&
            (best === null ||
                (pick === "max" ? value > best.value : value < best.value))
        )
            best = { at, value }
    return best
}

export type Granularity = "hour" | "day" | "month"

/** Um período por barra, com ou sem dados, para o eixo não esconder os vazios. */
export function fillBuckets(
    buckets: Bucket[],
    period: Pick<Period, "first" | "last" | "from" | "to">,
    granularity: Granularity,
    timeZone: string,
): Bucket[] {
    const starts: number[] = []
    if (granularity === "hour")
        for (
            let at = Math.floor(period.from / HOUR_MS) * HOUR_MS;
            at < period.to;
            at += HOUR_MS
        )
            starts.push(at)
    else if (granularity === "day")
        for (let date = period.first; date <= period.last;) {
            starts.push(startOf(date, timeZone))
            date = addDays(date, 1)
        }
    else
        for (let date = period.first; date <= period.last;) {
            starts.push(Date.parse(date))
            date = monthStart(date, 1)
        }
    const found = new Map(buckets.map((bucket) => [bucket.at, bucket]))
    const series = buckets[0]?.values.length ?? 1
    return starts.map(
        (at) =>
            found.get(at) ?? {
                at,
                values: Array<number | null>(series).fill(null),
                partial: false,
            },
    )
}
