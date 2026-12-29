"use client"

import { area, line } from "d3-shape"
import { siteDateTime, siteTime } from "@/_lib/shared/format.ts"
import type { Point } from "@/_lib/energy/series.ts"
import { timeTicks } from "@/_lib/energy/ticks.ts"
import { Chart, NoData, type Sides } from "./Chart.tsx"
import styles from "./Chart.module.css"

const DIGITS = { kW: 2, "%": 1, "°C": 1, V: 1, Hz: 2, "W/m²": 0 }
export type Unit = keyof typeof DIGITS

const HALF_HOUR_MS = 1_800_000

/** Incerteza de uma previsão. */
export interface Band {
    at: number
    low: number
    high: number
}

export function LineChart(props: {
    label: string
    unit: Unit
    color: string
    points: Point[]
    from: number
    to: number
    timeZone: string
    /** Cada ponto é a média de uma hora, e não uma leitura. */
    hourly: boolean
    /** Sentidos da potência, escritos em vez do sinal. */
    sides?: Sides
    /** O eixo inclui o zero. */
    zero?: boolean
    domain?: [number, number]
    limits?: { label: string; value: number }[]
    /** Previsão, e não leitura: a linha é tracejada. */
    forecast?: boolean
    band?: Band[]
}) {
    const { label, unit, color, points, from, to, timeZone } = props
    const { sides, limits = [], band = [] } = props
    const known = points.filter(
        (point): point is { at: number; value: number } => point.value !== null,
    )
    if (known.length === 0) return <NoData />

    const values = [
        ...known.map(({ value }) => value),
        ...limits.map(({ value }) => value),
        ...band.flatMap(({ low, high }) => [low, high]),
        ...(props.zero ? [0] : []),
    ]
    let min = values.reduce((a, b) => Math.min(a, b))
    let max = values.reduce((a, b) => Math.max(a, b))
    // Uma linha constante precisa de altura para aparecer.
    if (min === max) [min, max] = min === 0 ? [0, 1] : [min - 1, max + 1]

    const digits = DIGITS[unit]
    const number = new Intl.NumberFormat("pt-BR", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    })
    const text = (value: number) => {
        const shown = number.format(sides ? Math.abs(value) : value)
        const amount = unit === "%" ? `${shown}%` : `${shown} ${unit}`
        if (!sides || Math.abs(value) < 0.005) return amount
        return `${value > 0 ? sides.positive : sides.negative} ${amount}`
    }
    const ranges = new Map(band.map((range) => [range.at, range]))
    const rangeText = (at: number) => {
        const range = ranges.get(at)
        return range
            ? `${number.format(range.low)} a ${number.format(range.high)} ${unit}`
            : "—"
    }
    const when = (at: number) =>
        props.hourly
            ? `${siteDateTime(at - HALF_HOUR_MS, timeZone).split(" (")[0]} a ${siteTime(at + HALF_HOUR_MS, timeZone)}`
            : siteDateTime(at, timeZone)
    const x = (at: number, width: number) => ((at - from) / (to - from)) * width

    return (
        <Chart
            label={label}
            unit={unit}
            range={props.domain ?? [min, max]}
            fixed={props.domain !== undefined}
            xTicks={(width) =>
                timeTicks(from, to, timeZone, width).map(({ at, label }) => ({
                    x: x(at, width),
                    label,
                }))
            }
            count={known.length}
            position={(index, width) => x(known[index]?.at ?? from, width)}
            nearest={(position, width) =>
                closest(known, from + (position / width) * (to - from))
            }
            detail={(index) => {
                const point = known[index]
                return point
                    ? {
                          title: when(point.at),
                          lines: [
                              { text: text(point.value), color },
                              ...(ranges.has(point.at)
                                  ? [{ text: `Faixa: ${rangeText(point.at)}` }]
                                  : []),
                          ],
                      }
                    : { title: "", lines: [] }
            }}
            sides={sides}
            columns={[
                props.hourly ? "Média da hora" : "Horário",
                sides ? label : `${label} (${unit})`,
                ...(band.length > 0 ? ["Faixa"] : []),
            ]}
            rows={() =>
                known.map(({ at, value }) => [
                    when(at),
                    sides ? text(value) : number.format(value),
                    ...(band.length > 0 ? [rangeText(at)] : []),
                ])
            }
        >
            {({ y, width }) => (
                <>
                    {limits.map(({ label, value }) => (
                        <g key={label}>
                            <line
                                x2={width}
                                y1={y(value)}
                                y2={y(value)}
                                className={styles.limit}
                            />
                            <text
                                x={width}
                                y={y(value) - 4}
                                textAnchor="end"
                                className={styles.axis}
                            >
                                {label}
                            </text>
                        </g>
                    ))}
                    {band.length > 0 && (
                        <path
                            d={
                                area<Band>()
                                    .x(({ at }) => x(at, width))
                                    .y0(({ low }) => y(low))
                                    .y1(({ high }) => y(high))(band) ?? ""
                            }
                            fill={color}
                            fillOpacity={0.15}
                        />
                    )}
                    <path
                        d={
                            line<Point>()
                                .defined(({ value }) => value !== null)
                                .x(({ at }) => x(at, width))
                                .y(({ value }) => y(value ?? 0))(points) ?? ""
                        }
                        fill="none"
                        stroke={color}
                        strokeWidth={2}
                        strokeDasharray={props.forecast ? "6 5" : undefined}
                        strokeLinejoin="round"
                        // Uma leitura isolada entre falhas aparece como um ponto.
                        strokeLinecap="round"
                    />
                </>
            )}
        </Chart>
    )
}

/** Busca binária: os pontos estão em ordem. */
function closest(points: { at: number }[], at: number): number {
    let low = 0
    let high = points.length - 1
    while (low < high) {
        const middle = (low + high) >> 1
        if ((points[middle]?.at ?? 0) < at) low = middle + 1
        else high = middle
    }
    const before = points[low - 1]
    const after = points[low]
    return before && after && at - before.at < after.at - at ? low - 1 : low
}
