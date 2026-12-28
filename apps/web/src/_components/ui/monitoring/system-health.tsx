"use client"

import type { ServiceHealth, SystemHealth } from "@aton/api/schemas"
import {
    CircleCheck,
    OctagonAlert,
    TriangleAlert,
    type LucideIcon,
} from "lucide-react"
import { useEffect, useState } from "react"
import {
    HEALTH_LABEL,
    healthSummary,
    SERVICES,
} from "@/_lib/monitoring/health.ts"
import { elapsed } from "@/_lib/shared/format.ts"
import { useNow } from "@/_components/ui/common/now.tsx"
import { PageHeader, Table } from "@/_components/ui/layout/page.tsx"
import page from "@/_components/ui/layout/page.module.css"

const REFRESH_MS = 10_000
const TIMEOUT_MS = 15_000

const LOOK: Record<
    ServiceHealth["status"],
    { icon: LucideIcon; className: string }
> = {
    ok: { icon: CircleCheck, className: "" },
    not_ready: { icon: TriangleAlert, className: "text-warning" },
    unreachable: { icon: OctagonAlert, className: "text-critical" },
}

/** Verifica de novo a cada 10 segundos, só com a aba à vista. */
function useSystemHealth(initial: SystemHealth) {
    const [health, setHealth] = useState(initial)
    const [failed, setFailed] = useState(false)
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined
        let request: AbortController | undefined
        const stop = () => {
            clearTimeout(timer)
            request?.abort()
        }
        const check = async () => {
            const current = (request = new AbortController())
            try {
                const response = await fetch("/api/v1/system/health", {
                    signal: AbortSignal.any([
                        current.signal,
                        AbortSignal.timeout(TIMEOUT_MS),
                    ]),
                })
                // Sem sessão, recarregar leva ao login e volta a esta página.
                if (response.status === 401) return location.reload()
                if (!response.ok) throw new Error(`HTTP ${response.status}`)
                const next = (await response.json()) as SystemHealth
                if (current.signal.aborted) return
                setHealth(next)
                setFailed(false)
            } catch {
                if (current.signal.aborted) return
                setFailed(true)
            }
            timer = setTimeout(check, REFRESH_MS)
        }
        const follow = () => {
            stop()
            if (!document.hidden) void check()
        }
        // A primeira verificação veio com a página.
        if (!document.hidden) timer = setTimeout(check, REFRESH_MS)
        document.addEventListener("visibilitychange", follow)
        return () => {
            document.removeEventListener("visibilitychange", follow)
            stop()
        }
    }, [])
    return { health, failed }
}

export function SystemHealthView({ initial }: { initial: SystemHealth }) {
    const { health, failed } = useSystemHealth(initial)
    const now = useNow()
    const problem = health.services.some(({ status }) => status !== "ok")
    return (
        <>
            <PageHeader title="Saúde do sistema">
                <span>Toda a plataforma</span>
                <span className="tabular-nums">
                    Verificado {elapsed(now - Date.parse(health.checked_at))}
                </span>
            </PageHeader>
            <section className={page.section}>
                <div role="status">
                    {failed ? (
                        <p className="flex items-center gap-2 rounded-panel bg-warning-bg p-3">
                            <TriangleAlert
                                size={16}
                                strokeWidth={1.5}
                                aria-hidden
                                className="flex-none text-warning"
                            />
                            Não foi possível verificar agora: a API ou o banco
                            de dados não responde. A lista mostra a última
                            verificação.
                        </p>
                    ) : (
                        <h2>{healthSummary(health)}</h2>
                    )}
                </div>
                {!failed && problem && (
                    <p className="max-w-[70ch] text-text-secondary">
                        Um serviço que não está pronto costuma se recuperar
                        sozinho quando volta aquilo de que ele depende.
                    </p>
                )}
                <Table
                    label="Serviços"
                    rows={health.services}
                    rowKey={({ service }) => service}
                    columns={[
                        {
                            title: "Serviço",
                            cell: ({ service }) => (
                                <span className={page.name}>
                                    {SERVICES[service].name}
                                </span>
                            ),
                        },
                        {
                            title: "Função",
                            cell: ({ service }) => (
                                <span className="text-text-secondary">
                                    {SERVICES[service].purpose}
                                </span>
                            ),
                        },
                        {
                            title: "Estado",
                            cell: ({ status }) => (
                                <State status={status} old={failed} />
                            ),
                        },
                    ]}
                />
            </section>
        </>
    )
}

function State(props: { status: ServiceHealth["status"]; old: boolean }) {
    const { icon: Icon, className } = LOOK[props.status]
    return (
        <span
            className={`inline-flex items-center gap-1 ${props.old ? "text-text-secondary" : className}`}
        >
            <Icon
                size={16}
                strokeWidth={1.5}
                aria-hidden
                className="flex-none"
            />
            {HEALTH_LABEL[props.status]}
        </span>
    )
}
