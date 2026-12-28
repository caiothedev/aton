import type { AssetState } from "@aton/api/schemas"
import {
    Battery,
    Clock3,
    House,
    Plug,
    Sun,
    UtilityPole,
    type LucideIcon,
} from "lucide-react"
import {
    action,
    direction,
    flows,
    magnitude,
    sentence,
    type Entity,
    type EntityFlow,
} from "@/_lib/monitoring/flow.ts"

interface Place {
    name: string
    icon: LucideIcon
    color: string
    x: number
    y: number
    /** Onde começa o texto, e para que lado ele cresce. */
    text: { x: number; y: number; anchor: "start" | "middle" }
}

const CENTER = { x: 170, y: 144 }
const RADIUS = 22

/** Posições fixas: a pessoa aprende onde olhar. */
const PLACES: Record<Entity, Place> = {
    solar: {
        name: "Geração solar",
        icon: Sun,
        color: "var(--color-solar)",
        x: 170,
        y: 32,
        text: { x: 204, y: 20, anchor: "start" },
    },
    grid: {
        name: "Rede elétrica",
        icon: UtilityPole,
        color: "var(--color-grid)",
        x: 50,
        y: 144,
        text: { x: 50, y: 188, anchor: "middle" },
    },
    battery: {
        name: "Bateria",
        icon: Battery,
        color: "var(--color-battery)",
        x: 170,
        y: 256,
        text: { x: 204, y: 246, anchor: "start" },
    },
    load: {
        name: "Consumo",
        icon: Plug,
        color: "var(--color-load)",
        x: 290,
        y: 144,
        text: { x: 290, y: 188, anchor: "middle" },
    },
}
const ORDER: Entity[] = ["solar", "grid", "battery", "load"]

const MIN_WIDTH = 2
const MAX_WIDTH = 10

/** De onde vem e para onde vai a energia agora. */
export function EnergyFlow({ states }: { states: AssetState[] }) {
    const current = flows(states)
    const present = ORDER.flatMap((entity) => {
        const flow = current[entity]
        return flow ? [{ entity, flow }] : []
    })
    const largest = Math.max(
        ...present.map(({ flow }) => Math.abs(flow.power ?? 0)),
    )
    return (
        <>
            {/* Os mesmos dados em texto; o desenho não diz nada além deles. */}
            <ul className="visually-hidden">
                {present.map(({ entity, flow }) => (
                    <li key={entity}>
                        {PLACES[entity].name}: {sentence(entity, flow)}
                    </li>
                ))}
            </ul>
            <div className="max-md:-mx-4 max-md:overflow-x-auto" aria-hidden>
                {/* Mais estreito que 340 px, o texto ficaria abaixo de 12 px. */}
                <svg
                    viewBox="0 0 340 292"
                    className="mx-auto block w-full max-w-110 min-w-85"
                >
                    {present.map(({ entity, flow }) => (
                        <Line
                            key={entity}
                            entity={entity}
                            power={flow.power}
                            largest={largest}
                        />
                    ))}
                    <Node
                        x={CENTER.x}
                        y={CENTER.y}
                        icon={House}
                        color="var(--color-ink)"
                    />
                    {present.map(({ entity, flow }) => (
                        <Source key={entity} entity={entity} flow={flow} />
                    ))}
                </svg>
            </div>
        </>
    )
}

function Node(props: {
    x: number
    y: number
    icon: LucideIcon
    color: string
}) {
    const { x, y, icon: Icon, color } = props
    return (
        <>
            <circle
                cx={x}
                cy={y}
                r={RADIUS}
                className="fill-bg stroke-border"
            />
            <Icon
                x={x - 10}
                y={y - 10}
                size={20}
                strokeWidth={1.5}
                color={color}
            />
        </>
    )
}

function Line(props: {
    entity: Entity
    power: number | null
    largest: number
}) {
    const { entity, power, largest } = props
    const { x, y, color } = PLACES[entity]
    const length = Math.hypot(CENTER.x - x, CENTER.y - y)
    const unit = { x: (CENTER.x - x) / length, y: (CENTER.y - y) / length }
    const ends = {
        x1: x + unit.x * RADIUS,
        y1: y + unit.y * RADIUS,
        x2: CENTER.x - unit.x * RADIUS,
        y2: CENTER.y - unit.y * RADIUS,
    }
    const way = power === null ? 0 : direction(entity, power)
    if (power === null || way === 0)
        return (
            <line
                {...ends}
                stroke="var(--color-border-control)"
                strokeDasharray={power === null ? "4 4" : undefined}
            />
        )
    // A cor é a da origem. O que sai da instalação já é uma mistura: usa a tinta.
    const stroke = way > 0 ? color : "var(--color-ink)"
    const width =
        MIN_WIDTH + ((MAX_WIDTH - MIN_WIDTH) * Math.abs(power)) / largest
    const middle = { x: (x + CENTER.x) / 2, y: (y + CENTER.y) / 2 }
    const angle = (Math.atan2(unit.y * way, unit.x * way) * 180) / Math.PI
    return (
        <>
            <line {...ends} stroke={stroke} strokeWidth={width} />
            <path
                d="M-8 -10 L10 0 L-8 10 Z"
                fill={stroke}
                stroke="var(--color-bg)"
                strokeWidth={2}
                transform={`translate(${middle.x} ${middle.y}) rotate(${angle})`}
            />
        </>
    )
}

function Source({ entity, flow }: { entity: Entity; flow: EntityFlow }) {
    const { name, icon, color, x, y, text } = PLACES[entity]
    const { power, status } = flow
    const stale = status === "stale"
    const detail = power === null ? "Sem dados" : action(entity, power)
    return (
        <>
            <Node x={x} y={y} icon={icon} color={color} />
            <text textAnchor={text.anchor} x={text.x} y={text.y}>
                <tspan className="fill-text-secondary text-label">{name}</tspan>
                <tspan
                    x={text.x}
                    dy={20}
                    className={`text-[16px]/5 font-semibold tabular-nums ${stale ? "fill-text-secondary" : "fill-ink"}`}
                >
                    {power === null ? "—" : magnitude(power)}
                </tspan>
                <tspan
                    x={text.x}
                    dy={17}
                    className="fill-text-secondary text-caption"
                >
                    {detail}
                </tspan>
            </text>
            {stale && (
                // Sobre a borda do círculo, para nunca sair do desenho.
                <>
                    <circle
                        cx={x + 17}
                        cy={y - 17}
                        r={9}
                        fill="var(--color-bg)"
                    />
                    <Clock3
                        x={x + 9}
                        y={y - 25}
                        size={16}
                        strokeWidth={1.5}
                        color="var(--color-warning)"
                    />
                </>
            )}
        </>
    )
}
