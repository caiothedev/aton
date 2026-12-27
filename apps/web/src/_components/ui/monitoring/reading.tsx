"use client"

import type { AssetState } from "@aton/api/schemas"
import { Clock3 } from "lucide-react"
import { siteDateTime } from "@/_lib/shared/format.ts"
import {
    describe,
    freshnessText,
    statusAt,
    type Status,
} from "@/_lib/assets/state.ts"
import { useNow } from "@/_components/ui/common/now.tsx"

/** Dado ausente é um travessão, nunca zero. */
export const Missing = () => (
    <>
        <span aria-hidden>—</span>
        <span className="visually-hidden">Sem dados</span>
    </>
)

/** O que o equipamento faz agora. */
export function Activity({ state }: { state: AssetState }) {
    const text = describe(state)
    if (text === null) return <Missing />
    return (
        <span
            className={
                state.status === "stale" ? "text-text-secondary" : undefined
            }
        >
            {text}
        </span>
    )
}

export function Freshness(props: {
    occurredAt: string | null
    timeZone: string
    /** Atualidade já conhecida ou, em uma página parada, o prazo para calculá-la. */
    limit: { status: Status } | { staleAfter: number }
}) {
    const { occurredAt, timeZone, limit } = props
    const now = useNow()
    const status =
        "status" in limit
            ? limit.status
            : statusAt(occurredAt, limit.staleAfter, now)
    return (
        <span
            className="inline-flex items-center gap-1 text-caption text-text-muted tabular-nums"
            title={occurredAt ? siteDateTime(occurredAt, timeZone) : undefined}
        >
            {status !== "current" && (
                <Clock3
                    size={16}
                    strokeWidth={1.5}
                    aria-hidden
                    className="flex-none text-warning"
                />
            )}
            {freshnessText(status, occurredAt, timeZone, now)}
        </span>
    )
}
