import type { Asset } from "@aton/api/schemas"
import { ChevronLeft, ChevronRight } from "lucide-react"
import Form from "next/form"
import Link from "next/link"
import type { ReactNode } from "react"
import { siteDateTime } from "@/_lib/shared/format.ts"
import {
    local,
    periodText,
    type Period,
    type PeriodKind,
} from "@/_lib/energy/period.ts"
import type { EnergyContext } from "@/_server/energy.ts"
import styles from "./energy.module.css"
import { PeriodButton } from "./period-button.tsx"
import { LinkContent } from "@/_components/ui/common/busy.tsx"
import { Clock } from "@/_components/ui/common/now.tsx"
import { PageHeader, SimulatedLabel } from "@/_components/ui/layout/page.tsx"
import page from "@/_components/ui/layout/page.module.css"
import { Freshness, Missing } from "@/_components/ui/monitoring/reading.tsx"

const NAMES: Record<PeriodKind, string> = {
    day: "Dia",
    week: "Semana",
    month: "30 dias",
    year: "Ano",
}

/** Título, período e atualidade, comuns às páginas de energia. */
export function EnergyPage(props: {
    title: string
    context: EnergyContext
    path: string
    allowed: PeriodKind[]
    /** Equipamentos que a página mostra. */
    assets: Asset[]
    /** O que dizer quando a instalação não tem nenhum deles. */
    missing: string
    /** Há algo a mostrar no período. */
    hasData: boolean
    children: ReactNode
}) {
    const { title, context, path, allowed, assets, hasData } = props
    const { site, period, now, last } = context
    const base = `/organizations/${site.organization_id}/sites/${site.id}/${path}`
    const times = assets.map(({ id }) => last.get(id) ?? null)
    const known = times.filter((time) => time !== null).sort()
    // A página é tão atual quanto o equipamento que está há mais tempo sem leitura.
    const oldest = assets.find(
        ({ id }) => (last.get(id) ?? null) === (known[0] ?? null),
    )
    const latest = known.at(-1)
    return (
        <Clock serverNow={now}>
            <PageHeader title={title}>
                <span>{site.name}</span>
                <span>
                    {periodText(period)}, no fuso {site.timezone}
                </span>
                {oldest && known.length === times.length && (
                    <Freshness
                        occurredAt={known[0] ?? null}
                        limit={{ staleAfter: oldest.stale_after_seconds }}
                        timeZone={site.timezone}
                    />
                )}
                <SimulatedLabel />
            </PageHeader>
            {assets.length === 0 ? (
                <p>{props.missing}</p>
            ) : (
                <>
                    <PeriodPicker
                        base={base}
                        period={period}
                        allowed={allowed}
                        today={local(now, site.timezone).date}
                    />
                    {hasData ? (
                        props.children
                    ) : (
                        <div className={styles.empty}>
                            <h2>Sem leituras neste período</h2>
                            {latest ? (
                                <>
                                    <p>
                                        A última leitura é de{" "}
                                        {siteDateTime(latest, site.timezone)}.
                                    </p>
                                    <Link
                                        href={address(
                                            base,
                                            period.kind,
                                            local(
                                                Date.parse(latest),
                                                site.timezone,
                                            ).date,
                                        )}
                                    >
                                        <LinkContent>
                                            Ver o período da última leitura
                                        </LinkContent>
                                    </Link>
                                </>
                            ) : (
                                <p>
                                    Nenhum equipamento desta página enviou
                                    leituras ainda.
                                </p>
                            )}
                        </div>
                    )}
                </>
            )}
        </Clock>
    )
}

const address = (base: string, kind: PeriodKind, date: string) =>
    `${base}?period=${kind}&date=${date}`

function PeriodPicker(props: {
    base: string
    period: Period
    allowed: PeriodKind[]
    today: string
}) {
    const { base, period, allowed, today } = props
    const arrow = { size: 16, strokeWidth: 1.5, "aria-hidden": true } as const
    return (
        <div className={styles.picker} role="group" aria-label="Período">
            <div className={styles.kinds}>
                {allowed.map((kind) => (
                    <Link
                        key={kind}
                        href={address(base, kind, period.last)}
                        className={styles.option}
                        aria-current={kind === period.kind ? "true" : undefined}
                    >
                        <LinkContent>{NAMES[kind]}</LinkContent>
                    </Link>
                ))}
            </div>
            <div className={styles.steps}>
                <Link
                    href={address(base, period.kind, period.previous)}
                    className={styles.step}
                    aria-label="Período anterior"
                    title="Período anterior"
                >
                    <LinkContent className="inline-flex">
                        <ChevronLeft {...arrow} />
                    </LinkContent>
                </Link>
                {period.next ? (
                    <Link
                        href={address(base, period.kind, period.next)}
                        className={styles.step}
                        aria-label="Próximo período"
                        title="Próximo período"
                    >
                        <LinkContent className="inline-flex">
                            <ChevronRight {...arrow} />
                        </LinkContent>
                    </Link>
                ) : (
                    <span className={styles.step} aria-hidden>
                        <ChevronRight {...arrow} />
                    </span>
                )}
            </div>
            <Form action={base} className={styles.date}>
                <input type="hidden" name="period" value={period.kind} />
                <label>
                    {period.kind === "day" ? "Data" : "Até o dia"}
                    <input
                        // Outra data escolhida pelos links troca o campo.
                        key={period.last}
                        type="date"
                        name="date"
                        defaultValue={period.last}
                        max={today}
                        required
                    />
                </label>
                <PeriodButton />
            </Form>
        </div>
    )
}

export interface Stat {
    label: string
    /** null: não se sabe. */
    value: string | null
    note?: string | undefined
}

export const Stats = ({ items }: { items: Stat[] }) => (
    <dl className={styles.stats}>
        {items.map(({ label, value, note }) => (
            <div key={label}>
                <dt>{label}</dt>
                <dd className={styles.metric}>{value ?? <Missing />}</dd>
                {note && <dd className={styles.note}>{note}</dd>}
            </div>
        ))}
    </dl>
)

export const Section = (props: { title: string; children: ReactNode }) => (
    <section className={page.section}>
        <h2>{props.title}</h2>
        {props.children}
    </section>
)

export const Note = ({ children }: { children: ReactNode }) => (
    <p className={styles.note}>{children}</p>
)
