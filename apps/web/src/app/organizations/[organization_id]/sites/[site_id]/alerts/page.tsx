import type { Metadata } from "next"
import Link from "next/link"
import { AlertHistory } from "@/_components/ui/monitoring/alert-history.tsx"
import energy from "@/_components/ui/energy/energy.module.css"
import { Filters } from "@/_components/ui/energy/filters.tsx"
import { LiveAlerts } from "@/_components/ui/monitoring/live-alerts.tsx"
import { LinkContent } from "@/_components/ui/common/busy.tsx"
import { Clock } from "@/_components/ui/common/now.tsx"
import { PageHeader, SimulatedLabel } from "@/_components/ui/layout/page.tsx"
import page from "@/_components/ui/layout/page.module.css"
import { SEVERITY_LABEL } from "@/_lib/monitoring/alerts.ts"
import { canAcknowledge } from "@/_lib/organization/roles.ts"
import { api } from "@/_server/api.ts"

export const metadata: Metadata = { title: "Alertas" }

const SEVERITIES = ["critical", "warning", "info"] as const

export default async function AlertsPage(props: {
    params: Promise<{ organization_id: string; site_id: string }>
    searchParams: Promise<{
        view?: string
        severity?: string
        after?: string
    }>
}) {
    const { organization_id, site_id } = await props.params
    const search = await props.searchParams
    const history = search.view === "history"
    const [organization, site, states] = await Promise.all([
        api.organization(organization_id),
        api.site(organization_id, site_id),
        api.states(organization_id, site_id),
    ])
    const base = `/organizations/${organization_id}/sites/${site_id}/alerts`
    const serverNow = Date.now()
    const allowed = canAcknowledge(organization.role)

    return (
        <Clock serverNow={serverNow}>
            <PageHeader title="Alertas">
                <span>{site.name}</span>
                <span>Fuso: {site.timezone}</span>
                <SimulatedLabel />
            </PageHeader>
            <div className={energy.picker}>
                <Filters
                    label="Quais alertas"
                    options={[
                        { text: "Pendentes", href: base, current: !history },
                        {
                            text: "Histórico",
                            href: `${base}?view=history`,
                            current: history,
                        },
                    ]}
                />
            </div>
            {!allowed && (
                <p className={page.section}>
                    Seu papel é de leitura. Operadores, administradores e
                    proprietários reconhecem alertas.
                </p>
            )}
            {history ? (
                <History
                    base={base}
                    site={site}
                    names={Object.fromEntries(
                        states.map(({ asset_id, name }) => [asset_id, name]),
                    )}
                    severity={SEVERITIES.find((s) => s === search.severity)}
                    after={search.after}
                    canAcknowledge={allowed}
                />
            ) : (
                <LiveAlerts
                    key={site_id}
                    site={site}
                    states={states}
                    canAcknowledge={allowed}
                    serverNow={serverNow}
                />
            )}
        </Clock>
    )
}

async function History(props: {
    base: string
    site: Parameters<typeof AlertHistory>[0]["site"]
    names: Record<string, string>
    severity: (typeof SEVERITIES)[number] | undefined
    after: string | undefined
    canAcknowledge: boolean
}) {
    const { base, site, names, severity, after } = props
    const [{ items, next }, members] = await Promise.all([
        api.alerts(site.organization_id, { site_id: site.id, severity, after }),
        api.members(site.organization_id),
    ])
    const address = (search: Record<string, string>) =>
        `${base}?${new URLSearchParams({ view: "history", ...search })}`
    const kept: Record<string, string> = severity ? { severity } : {}
    return (
        <section className={page.section}>
            <h2>Histórico</h2>
            <Filters
                label="Severidade"
                options={[
                    { text: "Todas", href: address({}), current: !severity },
                    ...SEVERITIES.map((value) => ({
                        text: SEVERITY_LABEL[value],
                        href: address({ severity: value }),
                        current: value === severity,
                    })),
                ]}
            />
            {items.length === 0 ? (
                <p>Nenhum alerta {after ? "mais antigo" : "registrado"}.</p>
            ) : (
                <AlertHistory
                    site={site}
                    alerts={items}
                    assets={names}
                    people={Object.fromEntries(
                        members.map(({ user_id, name, email }) => [
                            user_id,
                            name ?? email ?? user_id,
                        ]),
                    )}
                    canAcknowledge={props.canAcknowledge}
                />
            )}
            {next && (
                <p>
                    <Link href={address({ ...kept, after: next })}>
                        <LinkContent>Ver mais antigos</LinkContent>
                    </Link>
                </p>
            )}
        </section>
    )
}
