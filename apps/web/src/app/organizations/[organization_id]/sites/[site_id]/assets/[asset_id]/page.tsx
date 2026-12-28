import type { Metadata } from "next"
import {
    CredentialActions,
    EditAsset,
} from "@/_components/ui/forms/asset-forms.tsx"
import { Details } from "@/_components/ui/common/details.tsx"
import { Clock } from "@/_components/ui/common/now.tsx"
import { PageHeader, SimulatedLabel } from "@/_components/ui/layout/page.tsx"
import page from "@/_components/ui/layout/page.module.css"
import {
    Activity,
    Freshness,
    Missing,
} from "@/_components/ui/monitoring/reading.tsx"
import { FIELD_INFO, FIELDS, fieldText } from "@/_lib/assets/configuration.ts"
import { CREDENTIAL } from "@/_lib/assets/credential.ts"
import { duration, siteDateTime } from "@/_lib/shared/format.ts"
import { canManage } from "@/_lib/organization/roles.ts"
import { ASSET_TYPES } from "@/_lib/assets/state.ts"
import { api } from "@/_server/api.ts"

export const metadata: Metadata = { title: "Equipamento" }

export default async function AssetPage(props: {
    params: Promise<{
        organization_id: string
        site_id: string
        asset_id: string
    }>
}) {
    const { organization_id, site_id, asset_id } = await props.params
    const [organization, site, asset, states] = await Promise.all([
        api.organization(organization_id),
        api.site(organization_id, site_id),
        api.asset(organization_id, site_id, asset_id),
        api.states(organization_id, site_id),
    ])
    const state = states.find((state) => state.asset_id === asset.id)
    const manager = canManage(organization.role)
    const { status, changed_at } = asset.credential

    return (
        <Clock serverNow={Date.now()}>
            <PageHeader
                title={asset.name}
                back={{
                    href: `/organizations/${organization_id}/sites/${site_id}/assets`,
                    text: "Equipamentos",
                }}
                action={manager && <EditAsset asset={asset} />}
            >
                <span>{site.name}</span>
                <span>{ASSET_TYPES[asset.type]}</span>
                <SimulatedLabel />
            </PageHeader>
            <section className={page.section}>
                <h2>Agora</h2>
                <Details
                    items={[
                        [
                            "Atividade",
                            state ? <Activity state={state} /> : <Missing />,
                        ],
                        [
                            "Comunicação",
                            <Freshness
                                key="freshness"
                                occurredAt={state?.occurred_at ?? null}
                                limit={{
                                    staleAfter: asset.stale_after_seconds,
                                }}
                                timeZone={site.timezone}
                            />,
                        ],
                    ]}
                />
            </section>
            <section className={page.section}>
                <h2>Configuração</h2>
                <Details
                    items={[
                        ["Identificador", asset.id],
                        [
                            "Atrasado depois de",
                            duration(asset.stale_after_seconds * 1000),
                        ],
                        ...FIELDS[asset.type].map((field): [string, string] => {
                            const value = asset.configuration[field]
                            return [
                                FIELD_INFO[field].label,
                                value === undefined
                                    ? "Não definido"
                                    : fieldText(field, value),
                            ]
                        }),
                    ]}
                />
            </section>
            <section className={page.section}>
                <h2>Acesso ao broker</h2>
                <p>
                    {CREDENTIAL[status]}
                    {changed_at &&
                        ` desde ${siteDateTime(changed_at, site.timezone)}`}
                </p>
                {manager ? (
                    <CredentialActions asset={asset} />
                ) : (
                    <p>
                        Proprietários e administradores editam o equipamento e a
                        credencial dele.
                    </p>
                )}
            </section>
        </Clock>
    )
}
