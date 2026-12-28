"use client"

import { scaleLinear, type ScaleLinear } from "d3-scale"
import {
    useEffect,
    useRef,
    useState,
    type KeyboardEvent,
    type PointerEvent,
    type ReactNode,
} from "react"
import styles from "./chart.module.css"

const HEIGHT = 240
const MARGIN = { top: 24, right: 12, bottom: 24, left: 48 }

export interface Detail {
    title: string
    lines: { text: string; color?: string }[]
}

export interface Plot {
    y: ScaleLinear<number, number>
    /** Largura da área dos dados. */
    width: number
}

export interface Sides {
    positive: string
    negative: string
}

/**
 * Eixos, cursor, tooltip e tabela, comuns a todos os gráficos. O cursor é um controle
 * deslizante: as setas percorrem os valores, e leitores de tela ouvem cada um.
 */
export function Chart(props: {
    label: string
    unit: string
    /** Do menor ao maior valor; os limites do eixo são arredondados. */
    range: [number, number]
    /** Limites exatos, como 0 a 100%. */
    fixed?: boolean
    xTicks: (width: number) => { x: number; label: string }[]
    count: number
    /** Posição horizontal de um item. */
    position: (index: number, width: number) => number
    nearest: (x: number, width: number) => number
    detail: (index: number) => Detail
    /** Nomes dos dois lados do zero. */
    sides?: Sides | undefined
    columns: string[]
    /** Montada só quando alguém abre a tabela. */
    rows: () => string[][]
    children: (plot: Plot) => ReactNode
}) {
    const { label, unit, range, count, sides } = props
    const box = useRef<HTMLDivElement>(null)
    // Até medir, usa uma largura qualquer; o excesso fica escondido.
    const [outer, setOuter] = useState(640)
    const [active, setActive] = useState<number | null>(null)
    // O tooltip some com o último valor, sem esvaziar no meio da transição.
    const [last, setLast] = useState<number | null>(null)
    if (active !== null && active !== last) setLast(active)
    const [table, setTable] = useState(false)
    useEffect(() => {
        const element = box.current
        if (!element) return
        const observer = new ResizeObserver(() => setOuter(element.clientWidth))
        observer.observe(element)
        return () => observer.disconnect()
    }, [])

    const width = Math.max(outer - MARGIN.left - MARGIN.right, 1)
    const bottom = HEIGHT - MARGIN.bottom
    const y = scaleLinear().domain(range).range([bottom, MARGIN.top])
    if (!props.fixed) y.nice(5)
    const ticks = y.ticks(5)
    const step = (ticks[1] ?? 1) - (ticks[0] ?? 0)
    const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9))
    const tick = new Intl.NumberFormat("pt-BR", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    })
    // Os dados podem ter mudado depois da última interação.
    const index = active === null ? null : Math.min(active, count - 1)
    const shown = Math.min(last ?? count - 1, count - 1)
    const detail = props.detail(shown)
    const cursor = props.position(shown, width)
    const open = index !== null || undefined
    const spoken = props.detail(index ?? count - 1)

    const move = (event: KeyboardEvent) => {
        const now = index ?? count - 1
        const page = Math.max(1, Math.round(count / 10))
        const targets: Record<string, number> = {
            ArrowLeft: now - 1,
            ArrowDown: now - 1,
            ArrowRight: now + 1,
            ArrowUp: now + 1,
            PageDown: now - page,
            PageUp: now + page,
            Home: 0,
            End: count - 1,
        }
        if (event.key === "Escape") setActive(null)
        const target = targets[event.key]
        if (target === undefined) return
        event.preventDefault()
        setActive(Math.min(Math.max(target, 0), count - 1))
    }
    const point = (event: PointerEvent) => {
        const { left } = event.currentTarget.getBoundingClientRect()
        const x = event.clientX - left - MARGIN.left
        setActive(props.nearest(Math.min(Math.max(x, 0), width), width))
    }

    return (
        <>
            <div
                ref={box}
                className={styles.plot}
                role="slider"
                tabIndex={0}
                aria-label={label}
                aria-valuemin={1}
                aria-valuemax={count}
                aria-valuenow={(index ?? count - 1) + 1}
                aria-valuetext={[
                    spoken.title,
                    ...spoken.lines.map(({ text }) => text),
                ].join(", ")}
                onKeyDown={move}
                onFocus={(event) => {
                    // Um clique já escolheu o ponto.
                    if (event.currentTarget.matches(":focus-visible"))
                        setActive(index ?? count - 1)
                }}
                onBlur={() => setActive(null)}
                onPointerDown={point}
                onPointerMove={point}
                onPointerLeave={({ pointerType }) => {
                    // No toque, o valor continua visível depois de soltar.
                    if (pointerType === "mouse") setActive(null)
                }}
            >
                <svg width={outer} height={HEIGHT} aria-hidden>
                    <text
                        x={MARGIN.left - 8}
                        y={12}
                        textAnchor="end"
                        className={styles.axis}
                    >
                        {unit}
                    </text>
                    {sides && (
                        <text x={MARGIN.left} y={12} className={styles.axis}>
                            ↑ {sides.positive} · ↓ {sides.negative}
                        </text>
                    )}
                    {ticks.map((value) => (
                        <g key={value}>
                            <line
                                x1={MARGIN.left}
                                x2={outer - MARGIN.right}
                                y1={y(value)}
                                y2={y(value)}
                                className={
                                    value === 0 ? styles.zero : styles.grid
                                }
                            />
                            <text
                                x={MARGIN.left - 8}
                                y={y(value) + 4}
                                textAnchor="end"
                                className={styles.axis}
                            >
                                {/* Com os lados nomeados, o sinal sobra. */}
                                {tick.format(sides ? Math.abs(value) : value)}
                            </text>
                        </g>
                    ))}
                    {props.xTicks(width).map(({ x, label }) => (
                        <text
                            key={x}
                            x={MARGIN.left + x}
                            y={HEIGHT - 6}
                            textAnchor="middle"
                            className={styles.axis}
                        >
                            {label}
                        </text>
                    ))}
                    <g transform={`translate(${MARGIN.left} 0)`}>
                        {props.children({ y, width })}
                        <line
                            x1={cursor}
                            x2={cursor}
                            y1={MARGIN.top}
                            y2={bottom}
                            className={`${styles.cursor} fade`}
                            data-open={open}
                        />
                    </g>
                </svg>
                <div
                    className={`${styles.tooltip} fade`}
                    data-open={open}
                    aria-hidden
                    // Do lado com mais espaço.
                    style={
                        cursor > width / 2
                            ? { right: outer - MARGIN.left - cursor + 8 }
                            : { left: MARGIN.left + cursor + 8 }
                    }
                >
                    <p>{detail.title}</p>
                    {detail.lines.map(({ text, color }) => (
                        <p key={text} className={styles.line}>
                            {color && <Mark color={color} />}
                            {text}
                        </p>
                    ))}
                </div>
            </div>
            <details onToggle={(event) => setTable(event.currentTarget.open)}>
                <summary className={styles.summary}>
                    Ver em tabela
                    <span className="visually-hidden">: {label}</span>
                </summary>
                {table && (
                    <DataTable
                        label={label}
                        columns={props.columns}
                        rows={props.rows()}
                    />
                )}
            </details>
        </>
    )
}

function DataTable(props: {
    label: string
    columns: string[]
    rows: string[][]
}) {
    const { label, columns, rows } = props
    return (
        // Recebe foco para rolar pelo teclado.
        <div
            className={styles.scroll}
            role="region"
            aria-label={`Tabela: ${label}`}
            tabIndex={0}
        >
            <table className={styles.table}>
                <thead>
                    <tr>
                        {columns.map((column) => (
                            <th key={column} scope="col">
                                {column}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row, index) => (
                        <tr key={index}>
                            {row.map((cell, column) => (
                                <td key={columns[column]}>{cell}</td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

export const Mark = ({ color }: { color: string }) => (
    <span className={styles.mark} style={{ background: color }} aria-hidden />
)

export const NoData = () => (
    <p className={styles.empty}>Sem leituras neste período</p>
)
