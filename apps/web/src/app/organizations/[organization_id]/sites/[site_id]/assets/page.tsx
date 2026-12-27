import type { Metadata } from "next"
import Link from "next/link"
import { NewAsset } from "../../../../../../components/asset-forms.tsx"
import { Notice } from "../../../../../../components/notice.tsx"
import { Clock } from "../../../../../../components/now.tsx"
import { PageHeader, Table } from "../../../../../../components/page.tsx"
import styles from "../../../../../../components/page.module.css"
import { Freshness } from "../../../../../../components/reading.tsx"
import { CREDENTIAL } from "../../../../../../lib/credential.ts"
import { canManage } from "../../../../../../lib/roles.ts"
import { ASSET_TYPES } from "../../../../../../lib/state.ts"
import { api } from "../../../../../../server/api.ts"

export const metadata: Metadata = { title: "Equipamentos" }

export default async function AssetsPage(props: {
    params: Promise<{ organization_id: string; site_id: string }>
}) {
    const { organization_id, site_id } = await props.params
    const [organization, site, assets, states] = await Promise.all([
        api.organization(organization_id),
        api.site(organization_id, site_id),
        api.assets(organization_id, site_id),
        api.states(organization_id, site_id),
    ])
    const lastReading = new Map(
        states.map((state) => [state.asset_id, state.occurred_at]),
    )
    const manager = canManage(organization.role)
    return (
        <Clock serverNow={Date.now()}>
            <PageHeader
                title="Equipamentos"
                action={manager && <NewAsset site={site} />}
            >
                <span>{site.name}</span>
                <span>Fuso: {site.timezone}</span>
            </PageHeader>
            {assets.length === 0 ? (
                <Notice title="Nenhum equipamento cadastrado">
                    <p>
                        {manager
                            ? "Cadastre o primeiro e emita a credencial com que ele envia leituras."
                            : "Proprietários e administradores cadastram equipamentos."}
                    </p>
                </Notice>
            ) : (
                <Table
                    label="Equipamentos"
                    rows={assets}
                    rowKey={(asset) => asset.id}
                    columns={[
                        {
                            title: "Nome",
                            cell: (asset) => (
                                <Link
                                    href={`/organizations/${organization_id}/sites/${site_id}/assets/${asset.id}`}
                                    className={styles.name}
                                >
                                    {asset.name}
                                </Link>
                            ),
                        },
                        {
                            title: "Tipo",
                            cell: (asset) => ASSET_TYPES[asset.type],
                        },
                        {
                            title: "Comunicação",
                            cell: (asset) => (
                                <Freshness
                                    occurredAt={
                                        lastReading.get(asset.id) ?? null
                                    }
                                    limit={{
                                        staleAfter: asset.stale_after_seconds,
                                    }}
                                    timeZone={site.timezone}
                                />
                            ),
                        },
                        {
                            title: "Acesso ao broker",
                            cell: (asset) =>
                                CREDENTIAL[asset.credential.status],
                        },
                    ]}
                />
            )}
        </Clock>
    )
}
