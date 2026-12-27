import type { Metadata } from "next"
import { Notice } from "../../../../../components/notice.tsx"
import { Clock } from "../../../../../components/now.tsx"
import { Overview } from "../../../../../components/overview.tsx"
import { canAcknowledge } from "../../../../../lib/roles.ts"
import { api } from "../../../../../server/api.ts"

export const metadata: Metadata = { title: "Visão geral" }

export default async function OverviewPage(props: {
    params: Promise<{ organization_id: string; site_id: string }>
}) {
    const { organization_id, site_id } = await props.params
    const [organization, site, assets, states] = await Promise.all([
        api.organization(organization_id),
        api.site(organization_id, site_id),
        api.assets(organization_id, site_id),
        api.states(organization_id, site_id),
    ])
    if (states.length === 0)
        return (
            <Notice title="Nenhum equipamento cadastrado">
                <p>
                    O estado de {site.name} aparece aqui quando houver
                    equipamentos nesta instalação.
                </p>
            </Notice>
        )
    const serverNow = Date.now()
    return (
        <Clock serverNow={serverNow}>
            <Overview
                // Outra instalação começa outra conexão.
                key={`${organization_id}/${site_id}`}
                site={site}
                assets={assets}
                states={states}
                canAcknowledge={canAcknowledge(organization.role)}
                serverNow={serverNow}
            />
        </Clock>
    )
}
