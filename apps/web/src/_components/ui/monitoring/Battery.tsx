import type { AssetState, Configuration } from "@aton/api/schemas"
import { TriangleAlert } from "lucide-react"
import { action, magnitude, direction } from "@/_lib/monitoring/flow.ts"
import { percent } from "@/_lib/shared/format.ts"
import { Freshness, Missing } from "./Reading.tsx"

const VALUE = "text-[16px]/6 font-semibold tabular-nums"

/** Texto do problema, ou null com a carga dentro dos limites. */
export function limitProblem(
    soc: number,
    { min_soc_percent: min, max_soc_percent: max }: Configuration,
): string | null {
    if (min !== undefined && soc < min)
        return `Abaixo do mínimo de ${percent(min)}`
    if (max !== undefined && soc > max)
        return `Acima do máximo de ${percent(max)}`
    return null
}

export function BatteryStatus(props: {
    state: AssetState
    configuration: Configuration
    timeZone: string
}) {
    const { state, configuration, timeZone } = props
    const {
        soc_percent: soc,
        soh_percent: soh,
        power_kw: power,
    } = state.measurements ?? {}
    const hasSoc = typeof soc === "number"
    const stale = state.status === "stale" ? "text-text-secondary" : ""
    // Um valor antigo não diz se o limite está sendo respeitado agora.
    const problem = hasSoc && !stale ? limitProblem(soc, configuration) : null
    const limits = [
        ["mín.", configuration.min_soc_percent],
        ["máx.", configuration.max_soc_percent],
    ] as const
    return (
        <article className="grid gap-3 not-first:mt-4" aria-label={state.name}>
            <dl className="flex flex-wrap gap-x-8 gap-y-3">
                <div>
                    <dt className="text-text-secondary">
                        Estado de carga (SOC)
                    </dt>
                    <dd className={`text-metric tabular-nums ${stale}`}>
                        {hasSoc ? percent(soc) : <Missing />}
                    </dd>
                </div>
                <div>
                    <dt className="text-text-secondary">Potência</dt>
                    <dd className={`${VALUE} ${stale}`}>
                        {typeof power === "number" ? (
                            direction("battery", power) === 0 ? (
                                action("battery", power)
                            ) : (
                                `${action("battery", power)} ${magnitude(power)}`
                            )
                        ) : (
                            <Missing />
                        )}
                    </dd>
                </div>
                <div>
                    <dt className="text-text-secondary">
                        Estado de saúde (SOH)
                    </dt>
                    <dd className={`${VALUE} ${stale}`}>
                        {typeof soh === "number" ? percent(soh) : <Missing />}
                    </dd>
                </div>
            </dl>
            <div
                className="relative mb-5 h-4 rounded-control bg-surface-strong"
                aria-hidden
            >
                {hasSoc && (
                    <div
                        className="h-full rounded-[inherit] bg-battery"
                        style={{ width: `${soc}%` }}
                    />
                )}
                {limits.map(([label, value]) =>
                    value === undefined ? null : (
                        <div
                            key={label}
                            className="absolute -inset-y-1 -ml-px w-0.5 bg-ink"
                            style={{ left: `${value}%` }}
                        >
                            <span className="absolute top-full left-1/2 -translate-x-1/2 text-caption whitespace-nowrap text-text-muted">
                                {label}
                            </span>
                        </div>
                    ),
                )}
            </div>
            {problem && (
                <p className="flex items-center gap-2 font-medium text-warning">
                    <TriangleAlert size={16} strokeWidth={1.5} aria-hidden />
                    {problem}
                </p>
            )}
            <Freshness
                occurredAt={state.occurred_at}
                timeZone={timeZone}
                limit={{ status: state.status }}
            />
        </article>
    )
}
