import type { AssetState, Configuration } from "@aton/api/schemas"
import { TriangleAlert } from "lucide-react"
import { action, magnitude, direction } from "../lib/flow.ts"
import { percent } from "../lib/format.ts"
import styles from "./battery.module.css"
import { Freshness, Missing } from "./reading.tsx"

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
    const stale = state.status === "stale" ? styles.stale : ""
    // Um valor antigo não diz se o limite está sendo respeitado agora.
    const problem = hasSoc && !stale ? limitProblem(soc, configuration) : null
    const limits = [
        ["mín.", configuration.min_soc_percent],
        ["máx.", configuration.max_soc_percent],
    ] as const
    return (
        <article className={styles.battery} aria-label={state.name}>
            <dl className={styles.numbers}>
                <div>
                    <dt>Estado de carga (SOC)</dt>
                    <dd className={`${styles.metric} ${stale}`}>
                        {hasSoc ? percent(soc) : <Missing />}
                    </dd>
                </div>
                <div>
                    <dt>Potência</dt>
                    <dd className={stale}>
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
                    <dt>Estado de saúde (SOH)</dt>
                    <dd className={stale}>
                        {typeof soh === "number" ? percent(soh) : <Missing />}
                    </dd>
                </div>
            </dl>
            <div className={styles.track} aria-hidden>
                {hasSoc && (
                    <div className={styles.fill} style={{ width: `${soc}%` }} />
                )}
                {limits.map(([label, value]) =>
                    value === undefined ? null : (
                        <div
                            key={label}
                            className={styles.limit}
                            style={{ left: `${value}%` }}
                        >
                            <span>{label}</span>
                        </div>
                    ),
                )}
            </div>
            {problem && (
                <p className={styles.warning}>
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
