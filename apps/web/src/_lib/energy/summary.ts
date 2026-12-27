import { kw, kwh, siteDateTime } from "@/_lib/shared/format.ts"
import { extreme, total, type Bucket, type Point } from "./series.ts"

const PARTIAL = "Parcial: o contador de um equipamento voltou atrás"

/** Energia de um período, dizendo quando falta uma parte dela. */
export function energyStat(label: string, buckets: Bucket[], index = 0) {
    const { value, partial } = total(buckets, index)
    return {
        label,
        value: value === null ? null : kwh(value),
        note: value !== null && partial ? PARTIAL : undefined,
    }
}

export function peakStat(
    label: string,
    points: Point[],
    hourly: boolean,
    timeZone: string,
) {
    const peak = extreme(points, "max")
    return {
        label: hourly ? `${label} (média da hora)` : label,
        value: peak?.value == null ? null : kw(peak.value),
        note: peak ? siteDateTime(peak.at, timeZone) : undefined,
    }
}

/** Alguma linha ou barra tem valor. */
export const anyData = (
    lines: (Point[] | undefined)[],
    buckets: Bucket[] = [],
) =>
    lines.some((points) => points?.some(({ value }) => value !== null)) ||
    buckets.some(({ values }) => values.some((value) => value !== null))

/** Com mais de um equipamento, o gráfico diz de qual deles é. */
export const assetLabel = (
    label: string,
    asset: { name: string },
    assets: unknown[],
) => (assets.length > 1 ? `${label} de ${asset.name}` : label)
