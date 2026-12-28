"use client"

import type { Alert } from "@aton/api/schemas"
import {
    Info,
    OctagonAlert,
    TriangleAlert,
    type LucideIcon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import {
    alertStatus,
    alertText,
    pending,
    SEVERITY_LABEL,
} from "@/_lib/monitoring/alerts.ts"
import { elapsed, siteDateTime } from "@/_lib/shared/format.ts"
import { Button } from "@/_components/ui/common/Button.tsx"
import { useNow } from "@/_components/ui/common/Now.tsx"
import { AlertsSkeleton } from "@/_components/ui/layout/Skeleton.tsx"

const ICONS: Record<Alert["severity"], LucideIcon> = {
    critical: OctagonAlert,
    warning: TriangleAlert,
    info: Info,
}
const BACKGROUND: Record<Alert["severity"], string> = {
    critical: "bg-critical-bg",
    warning: "bg-warning-bg",
    info: "",
}
const LABEL: Record<Alert["severity"], string> = {
    critical: "rounded-control bg-critical px-2 text-bg",
    warning: "text-warning",
    info: "",
}
const DAY_MS = 86_400_000
const FIRST = 5

export function Alerts(props: {
    title: string
    /** undefined enquanto não chegam. */
    alerts: Alert[] | undefined
    lost: boolean
    names: Map<string, string>
    timeZone: string
    /** Reconhece no servidor; ausente para quem só pode ler. */
    acknowledge: ((id: string) => Promise<void>) | undefined
}) {
    const { title, alerts, lost, names, timeZone, acknowledge } = props
    const [all, setAll] = useState(false)
    const heading = useRef<HTMLHeadingElement>(null)
    const items = alerts && pending(alerts)
    const nameOf = (alert: Alert) => names.get(alert.asset_id) ?? alert.asset_id
    return (
        <>
            <h2 ref={heading} tabIndex={-1}>
                {title}
                {items && items.length > 0 ? ` (${items.length})` : ""}
            </h2>
            <NewCritical items={items} nameOf={nameOf} />
            {!items &&
                (lost ? (
                    <p className="wrap-anywhere text-text-secondary">
                        Não foi possível carregar os alertas.
                    </p>
                ) : (
                    <AlertsSkeleton />
                ))}
            {items?.length === 0 && (
                <p className="wrap-anywhere text-text-secondary">
                    Nenhum alerta aberto nesta instalação.
                </p>
            )}
            {items && items.length > 0 && (
                <ul className="grid gap-2">
                    {items.slice(0, all ? undefined : FIRST).map((alert) => (
                        <AlertItem
                            key={alert.id}
                            alert={alert}
                            name={nameOf(alert)}
                            timeZone={timeZone}
                            acknowledge={
                                acknowledge &&
                                (async () => {
                                    await acknowledge(alert.id)
                                    // O botão some; sem isto, o foco se perderia.
                                    heading.current?.focus()
                                })
                            }
                        />
                    ))}
                </ul>
            )}
            {items && items.length > FIRST && (
                <Button
                    variant="quiet"
                    className="justify-self-start"
                    aria-expanded={all}
                    onClick={() => setAll(!all)}
                >
                    {all
                        ? "Mostrar menos"
                        : `Mostrar mais ${items.length - FIRST}`}
                </Button>
            )}
        </>
    )
}

export function AlertItem(props: {
    alert: Alert
    /** O que houve depois da abertura. */
    outcome?: string
    name: string
    timeZone: string
    acknowledge: (() => Promise<void>) | undefined
}) {
    const { alert, name, timeZone, outcome, acknowledge } = props
    const now = useNow()
    const [state, setState] = useState<"idle" | "sending" | "failed">("idle")
    const Icon = ICONS[alert.severity]
    const age = now - Date.parse(alert.opened_at)
    const exact = siteDateTime(alert.opened_at, timeZone)
    const send = async () => {
        setState("sending")
        try {
            await acknowledge?.()
            setState("idle")
        } catch {
            setState("failed")
        }
    }
    return (
        <li
            className={`grid gap-2 rounded-panel border border-border p-3 ${BACKGROUND[alert.severity]}`}
        >
            <span
                className={`inline-flex items-center gap-1 justify-self-start font-medium ${LABEL[alert.severity]}`}
            >
                <Icon size={16} strokeWidth={1.5} aria-hidden />
                {SEVERITY_LABEL[alert.severity]}
            </span>
            <span>
                <span className="font-medium wrap-anywhere">
                    {alertText(alert)}
                </span>
                <br />
                <span className="wrap-anywhere text-text-secondary">
                    {name} · {alertStatus(alert)} ·{" "}
                    <time dateTime={alert.opened_at} title={exact}>
                        {age < DAY_MS ? elapsed(age) : exact}
                    </time>
                    {outcome && (
                        <>
                            <br />
                            {outcome}
                        </>
                    )}
                </span>
            </span>
            {acknowledge && !alert.acknowledged_at && (
                <Button
                    className="justify-self-start"
                    busy={state === "sending"}
                    onClick={send}
                >
                    Reconhecer
                    <span className="visually-hidden">
                        : {alertText(alert)}, {name}
                    </span>
                </Button>
            )}
            {state === "failed" && (
                <p role="alert" className="text-critical">
                    Não foi possível reconhecer. Tente novamente.
                </p>
            )}
        </li>
    )
}

/** Anuncia a leitores de tela só os críticos que surgem com a página aberta. */
function NewCritical(props: {
    items: Alert[] | undefined
    nameOf: (alert: Alert) => string
}) {
    const { items, nameOf } = props
    const known = useRef<Set<string>>(undefined)
    const [text, setText] = useState("")
    useEffect(() => {
        if (!items) return
        const critical = items.filter(({ severity }) => severity === "critical")
        const fresh = critical.filter(({ id }) => !known.current?.has(id))
        if (known.current && fresh.length > 0)
            setText(
                fresh
                    .map((a) => `Alerta crítico: ${alertText(a)}, ${nameOf(a)}`)
                    .join(". "),
            )
        known.current = new Set([
            ...(known.current ?? []),
            ...critical.map(({ id }) => id),
        ])
    })
    return (
        <p aria-live="assertive" className="visually-hidden">
            {text}
        </p>
    )
}
