"use client"

import { kwh, siteTime } from "@/_lib/shared/format.ts"
import { local } from "@/_lib/energy/period.ts"
import type { Bucket, Granularity } from "@/_lib/energy/series.ts"
import { monthLabel } from "@/_lib/energy/ticks.ts"
import { Chart, Mark, NoData } from "./chart.tsx"
import styles from "./chart.module.css"

const HOUR_MS = 3_600_000
/** Espaço entre partes empilhadas, para separá-las sem depender da cor. */
const GAP = 2

export interface BarSeries {
    name: string
    color: string
    /** Desenhada para baixo do zero, como a energia exportada. */
    down?: boolean
}

/** Energia por hora, dia ou mês. Séries do mesmo lado do zero ficam empilhadas. */
export function BarChart(props: {
    label: string
    series: BarSeries[]
    /** Um por período, inclusive os vazios. */
    buckets: Bucket[]
    /** Quantos já começaram; o futuro só ocupa espaço no eixo. */
    past: number
    granularity: Granularity
    timeZone: string
    /** Topo comum, para comparar dois gráficos. */
    max?: number
}) {
    const { label, series, buckets, past, granularity, timeZone } = props
    const known = buckets.some(({ values }) =>
        values.some((value) => value !== null),
    )
    if (!known) return <NoData />

    const stack = ({ values }: Bucket, down: boolean) =>
        values.reduce<number>(
            (sum, value, index) =>
                Boolean(series[index]?.down) === down
                    ? sum + (value ?? 0)
                    : sum,
            0,
        )
    const top = Math.max(
        props.max ?? 0,
        ...buckets.map((bucket) => stack(bucket, false)),
    )
    const depth = Math.max(...buckets.map((bucket) => stack(bucket, true)))
    // Um mês é guardado como data, sem fuso.
    const date = (at: number) =>
        local(at, granularity === "month" ? "UTC" : timeZone).date
    const day = (at: number) => date(at).split("-").reverse()
    const short = (at: number) =>
        granularity === "hour"
            ? siteTime(at, timeZone).slice(0, 5)
            : granularity === "day"
              ? day(at).slice(0, 2).join("/")
              : monthLabel(date(at)).slice(0, 4)
    const long = (at: number) =>
        granularity === "hour"
            ? `${day(at).join("/")}, ${short(at)} a ${siteTime(at + HOUR_MS, timeZone)}`
            : granularity === "day"
              ? day(at).join("/")
              : monthLabel(date(at))
    const amount = (value: number | null, partial: boolean) =>
        value === null
            ? "sem dados"
            : `${kwh(value)}${partial ? " (parcial)" : ""}`

    const up = series.find(({ down }) => !down)
    const down = series.find(({ down }) => down)
    const distinct = new Set(series.map(({ color }) => color)).size > 1
    return (
        <>
            {distinct && (
                <ul className={styles.legend}>
                    {series.map(({ name, color }) => (
                        <li key={name}>
                            <Mark color={color} />
                            {name}
                        </li>
                    ))}
                </ul>
            )}
            <Chart
                label={label}
                unit="kWh"
                range={[-depth, top === 0 && depth === 0 ? 1 : top]}
                xTicks={(width) => {
                    const slot = width / buckets.length
                    const every = Math.max(1, Math.ceil(48 / slot))
                    return buckets.flatMap(({ at }, index) =>
                        index % every === 0
                            ? [{ x: (index + 0.5) * slot, label: short(at) }]
                            : [],
                    )
                }}
                count={past}
                position={(index, width) =>
                    ((index + 0.5) * width) / buckets.length
                }
                nearest={(x, width) =>
                    Math.min(Math.floor((x / width) * buckets.length), past - 1)
                }
                detail={(index) => {
                    const bucket = buckets[index]
                    if (!bucket) return { title: "", lines: [] }
                    return {
                        title: long(bucket.at),
                        lines: series.map(({ name, color }, n) => ({
                            text: `${name}: ${amount(bucket.values[n] ?? null, bucket.partial)}`,
                            color,
                        })),
                    }
                }}
                sides={
                    up && down
                        ? { positive: up.name, negative: down.name }
                        : undefined
                }
                columns={["Período", ...series.map(({ name }) => name)]}
                rows={() =>
                    buckets
                        .slice(0, past)
                        .map(({ at, values, partial }) => [
                            long(at),
                            ...series.map((_, n) =>
                                amount(values[n] ?? null, partial),
                            ),
                        ])
                }
            >
                {({ y, width }) => {
                    const slot = width / buckets.length
                    const bar = Math.max(1, slot * 0.7)
                    return buckets.map((bucket, index) => {
                        const reached = { up: 0, down: 0 }
                        return series.map(({ name, color, down }, n) => {
                            const value = bucket.values[n] ?? 0
                            if (value === 0) return null
                            const side = down ? "down" : "up"
                            const start = reached[side]
                            const end = start + (down ? -value : value)
                            reached[side] = end
                            const height = Math.abs(y(start) - y(end))
                            const gap = start === 0 ? 0 : Math.min(GAP, height)
                            return (
                                <rect
                                    key={`${bucket.at}/${name}`}
                                    x={index * slot + (slot - bar) / 2}
                                    y={
                                        y(Math.max(start, end)) +
                                        (down ? gap : 0)
                                    }
                                    width={bar}
                                    height={height - gap}
                                    fill={color}
                                />
                            )
                        })
                    })
                }}
            </Chart>
        </>
    )
}
