import type { Metadata } from "next"
import Link from "next/link"
import { LinkContent } from "@/_components/ui/common/Busy.tsx"
import { PageHeader } from "@/_components/ui/layout/Page.tsx"
import page from "@/_components/ui/layout/Page.module.css"
import { auditAction, auditChanges } from "@/_lib/organization/audit.ts"
import { siteDateTime } from "@/_lib/shared/format.ts"
import { canManage } from "@/_lib/organization/roles.ts"
import { api } from "@/_server/api.ts"

export const metadata: Metadata = { title: "Alterações" }

export default async function AuditPage(props: {
    params: Promise<{ organization_id: string }>
    searchParams: Promise<{ after?: string }>
}) {
    const { organization_id } = await props.params
    const { after } = await props.searchParams
    const organization = await api.organization(organization_id)
    const base = `/organizations/${organization_id}/settings`
    const back = { href: base, text: "Organização" }
    if (!canManage(organization.role))
        return (
            <>
                <PageHeader title="Alterações" back={back} />
                <p>
                    Só proprietários e administradores veem as alterações. Peça
                    a um proprietário para mudar o seu papel.
                </p>
            </>
        )
    const [{ items, next }, members, sites] = await Promise.all([
        api.audit(organization_id, after),
        api.members(organization_id),
        api.sites(organization_id),
    ])
    // As alterações são da organização, que pode ter instalações em fusos diferentes.
    const zones = new Set(sites.map(({ timezone }) => timezone))
    const timeZone = zones.size === 1 ? (sites[0]?.timezone ?? "UTC") : "UTC"
    const people = new Map(
        members.map(({ user_id, name, email }) => [user_id, name ?? email]),
    )

    return (
        <>
            <PageHeader title="Alterações" back={back}>
                <span>{organization.name}</span>
                <span>Fuso: {timeZone}</span>
            </PageHeader>
            {items.length === 0 ? (
                <p>Nenhuma alteração {after ? "mais antiga" : "registrada"}.</p>
            ) : (
                <ul className={page.list}>
                    {items.map((event) => (
                        <li key={event.id} className={page.entry}>
                            <p className={page.name}>{auditAction(event)}</p>
                            <p className={page.secondary}>
                                {event.target} ·{" "}
                                {event.user_id
                                    ? (people.get(event.user_id) ??
                                      `quem já saiu (${event.user_id})`)
                                    : "fora do dashboard e da API"}{" "}
                                · {siteDateTime(event.occurred_at, timeZone)}
                            </p>
                            <details>
                                <summary>
                                    Ver o que mudou
                                    <span className="visually-hidden">
                                        : {auditAction(event)}, {event.target}
                                    </span>
                                </summary>
                                <ul>
                                    {auditChanges(event).map((line) => (
                                        <li key={line}>{line}</li>
                                    ))}
                                </ul>
                            </details>
                        </li>
                    ))}
                </ul>
            )}
            {next && (
                <p className={page.more}>
                    <Link href={`${base}/audit?after=${next}`}>
                        <LinkContent>Ver mais antigas</LinkContent>
                    </Link>
                </p>
            )}
        </>
    )
}
