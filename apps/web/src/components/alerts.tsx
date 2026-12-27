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
} from "../lib/alerts.ts"
import { elapsed, siteDateTime } from "../lib/format.ts"
import styles from "./alerts.module.css"
import button from "./button.module.css"
import { useNow } from "./now.tsx"

const ICONS: Record<Alert["severity"], LucideIcon> = {
    critical: OctagonAlert,
    warning: TriangleAlert,
    info: Info,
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
            {!items && (
                <p className={styles.details}>
                    {lost
                        ? "Não foi possível carregar os alertas."
                        : "Carregando alertas…"}
                </p>
            )}
            {items?.length === 0 && (
                <p className={styles.details}>
                    Nenhum alerta aberto nesta instalação.
                </p>
            )}
            {items && items.length > 0 && (
                <ul className={styles.list}>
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
                <button
                    type="button"
                    className={`${button.button} ${button.quiet} ${styles.actions}`}
                    aria-expanded={all}
                    onClick={() => setAll(!all)}
                >
                    {all
                        ? "Mostrar menos"
                        : `Mostrar mais ${items.length - FIRST}`}
                </button>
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
        <li className={`${styles.alert} ${styles[alert.severity] ?? ""}`}>
            <span className={styles.severity}>
                <Icon size={16} strokeWidth={1.5} aria-hidden />
                {SEVERITY_LABEL[alert.severity]}
            </span>
            <span>
                <span className={styles.what}>{alertText(alert)}</span>
                <br />
                <span className={styles.details}>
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
                <button
                    type="button"
                    className={`${button.button} ${button.secondary} ${styles.actions}`}
                    disabled={state === "sending"}
                    onClick={send}
                >
                    Reconhecer
                    <span className="visually-hidden">
                        : {alertText(alert)}, {name}
                    </span>
                </button>
            )}
            {state === "failed" && (
                <p role="alert" className={styles.failure}>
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
