import type { Metadata } from "next"
import { Details } from "../../../../../../components/details.tsx"
import { EditSite } from "../../../../../../components/organization-forms.tsx"
import { PageHeader } from "../../../../../../components/page.tsx"
import page from "../../../../../../components/page.module.css"
import {
    DeleteTariff,
    TariffDialog,
} from "../../../../../../components/tariff-form.tsx"
import { local } from "../../../../../../lib/period.ts"
import { canManage } from "../../../../../../lib/roles.ts"
import {
    dated,
    daysText,
    plainDate,
    priceText,
} from "../../../../../../lib/tariff.ts"
import { api } from "../../../../../../server/api.ts"

export const metadata: Metadata = { title: "Instalação" }

export default async function SiteSettingsPage(props: {
    params: Promise<{ organization_id: string; site_id: string }>
}) {
    const { organization_id, site_id } = await props.params
    const [organization, site, tariffs] = await Promise.all([
        api.organization(organization_id),
        api.site(organization_id, site_id),
        api.tariffs(organization_id, site_id),
    ])
    const manager = canManage(organization.role)
    const today = local(Date.now(), site.timezone).date
    const taken = tariffs.map(({ valid_from }) => valid_from)
    return (
        <>
            <PageHeader
                title={site.name}
                back={{
                    href: `/organizations/${organization_id}/settings`,
                    text: "Organização",
                }}
                action={manager && <EditSite site={site} />}
            >
                <span>Identificador: {site.id}</span>
                <span>Fuso: {site.timezone}</span>
            </PageHeader>
            {!manager && (
                <p className={page.section}>
                    Proprietários e administradores alteram a instalação e as
                    tarifas dela.
                </p>
            )}
            <section className={page.section}>
                <div className={page.top}>
                    <h2>Tarifas</h2>
                    {manager && (
                        <TariffDialog site={site} today={today} taken={taken} />
                    )}
                </div>
                {tariffs.length === 0 ? (
                    <p>Nenhuma tarifa cadastrada.</p>
                ) : (
                    <ul className={page.list}>
                        {dated(tariffs, today).map(({ tariff, status }) => (
                            <li key={tariff.valid_from} className={page.entry}>
                                <div className={page.top}>
                                    <div>
                                        <h3 className={page.name}>
                                            {tariff.name}
                                        </h3>
                                        <p className={page.secondary}>
                                            {status} · a partir de{" "}
                                            {plainDate(tariff.valid_from)}
                                        </p>
                                    </div>
                                    {manager && (
                                        <div className={page.actions}>
                                            <TariffDialog
                                                site={site}
                                                tariff={tariff}
                                                today={today}
                                                taken={taken}
                                            />
                                            <DeleteTariff
                                                site={site}
                                                tariff={tariff}
                                            />
                                        </div>
                                    )}
                                </div>
                                <Details
                                    items={[
                                        [
                                            "Compra",
                                            priceText(
                                                tariff.import_price_per_kwh,
                                                tariff.currency,
                                            ),
                                        ],
                                        [
                                            "Venda",
                                            priceText(
                                                tariff.export_price_per_kwh,
                                                tariff.currency,
                                            ),
                                        ],
                                        ...tariff.periods.map(
                                            (
                                                period,
                                                index,
                                            ): [string, string] => [
                                                `${index + 1}. ${period.name}: ${daysText(period.days)}, ${period.start_time} às ${period.end_time}`,
                                                priceText(
                                                    period.import_price_per_kwh,
                                                    tariff.currency,
                                                ),
                                            ],
                                        ),
                                    ]}
                                />
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </>
    )
}
