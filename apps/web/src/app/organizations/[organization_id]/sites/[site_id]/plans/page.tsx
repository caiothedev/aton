import type { Plan, PlanningCheck, PlanSummary, Site } from "@aton/api/schemas"
import type { Metadata } from "next"
import Link from "next/link"
import { LineChart, type Band } from "@/_components/ui/charts/LineChart.tsx"
import { LinkContent } from "@/_components/ui/common/Busy.tsx"
import { Details } from "@/_components/ui/common/Details.tsx"
import { CostBars } from "@/_components/ui/energy/CostBars.tsx"
import { Note, Section, Stats } from "@/_components/ui/energy/Energy.tsx"
import energy from "@/_components/ui/energy/Energy.module.css"
import { Filters } from "@/_components/ui/energy/Filters.tsx"
import { PlanActions } from "@/_components/ui/energy/PlanActions.tsx"
import {
    PageHeader,
    SimulatedLabel,
    Table,
} from "@/_components/ui/layout/Page.tsx"
import page from "@/_components/ui/layout/Page.module.css"
import {
    forecastText,
    INTERVAL_MS,
    money,
    PLAN_STATUS,
    planSteps,
    problems,
    reasonText,
    savingText,
    type PlanStep,
} from "@/_lib/energy/plan.ts"
import { priceText } from "@/_lib/energy/tariff.ts"
import { canDecide } from "@/_lib/organization/roles.ts"
import {
    kw,
    kwh,
    percent,
    siteDateTime,
    siteTime,
} from "@/_lib/shared/format.ts"
import { api } from "@/_server/api.ts"

export const metadata: Metadata = { title: "Planos de energia" }

export default async function PlansPage(props: {
    params: Promise<{ organization_id: string; site_id: string }>
    searchParams: Promise<{ view?: string; plan?: string; after?: string }>
}) {
    const { organization_id, site_id } = await props.params
    const search = await props.searchParams
    const latest = (status: PlanSummary["status"]) =>
        api.plans(organization_id, site_id, { status, limit: "1" })
    const [organization, site, planning, proposals, approvals, decided] =
        await Promise.all([
            api.organization(organization_id),
            api.site(organization_id, site_id),
            api.planning(organization_id, site_id),
            latest("proposed"),
            latest("approved"),
            api.plans(organization_id, site_id, {
                decided: "true",
                limit: "10",
                after: search.after,
            }),
        ])
    const [proposed] = proposals.items
    const [approved] = approvals.items
    const chosen =
        search.plan ??
        (search.view === "approved" ? approved : (proposed ?? approved))?.id
    const plan = chosen
        ? await api.plan(organization_id, site_id, chosen)
        : undefined
    const base = `/organizations/${organization_id}/sites/${site_id}`
    const here = `${base}/plans`
    const allowed = canDecide(organization.role)
    const open = plan?.status === "proposed" || plan?.status === "approved"

    return (
        <>
            <PageHeader
                title="Planos de energia"
                {...(search.plan && {
                    back: { href: here, text: "Plano atual" },
                })}
                action={
                    plan && open && allowed ? (
                        <PlanActions site={site} plan={plan} />
                    ) : undefined
                }
            >
                <span>{site.name}</span>
                <span>Fuso: {site.timezone}</span>
                <SimulatedLabel />
            </PageHeader>
            {!allowed && (
                <p className={page.section}>
                    Seu papel é de leitura. Operadores, administradores e
                    proprietários aprovam e cancelam planos.
                </p>
            )}
            {!search.plan && proposed && approved && (
                <div className={energy.picker}>
                    <Filters
                        label="Qual plano"
                        options={[
                            {
                                text: "Proposto",
                                href: here,
                                current: plan?.id === proposed.id,
                            },
                            {
                                text: "Aprovado",
                                href: `${here}?view=approved`,
                                current: plan?.id === approved.id,
                            },
                        ]}
                    />
                </div>
            )}
            {!search.plan && <Problems planning={planning} base={base} />}
            {plan && <PlanView site={site} plan={plan} />}
            <History
                site={site}
                here={here}
                plans={decided.items}
                next={decided.next}
                older={search.after !== undefined}
            />
        </>
    )
}

/** Por que não há um plano novo, e onde resolver. */
function Problems(props: { planning: PlanningCheck; base: string }) {
    const { planning, base } = props
    const found = problems(planning)
    if (planning.checked_at === null)
        return (
            <p className={page.section}>
                Esta instalação ainda não foi analisada. A primeira análise
                começa em até um minuto.
            </p>
        )
    if (found.length === 0) return null
    return (
        <Section title="O que falta para um novo plano">
            <ul className={page.list}>
                {found.map(({ code, text, place }) => (
                    <li key={code} className={page.row}>
                        <span className="max-w-[70ch]">{text}</span>
                        {place && (
                            <Link href={`${base}/${place}`}>
                                {place === "assets"
                                    ? "Ver equipamentos"
                                    : "Ver tarifas"}
                            </Link>
                        )}
                    </li>
                ))}
            </ul>
            <Note>A análise se repete a cada 5 minutos.</Note>
        </Section>
    )
}

function PlanView({ site, plan }: { site: Site; plan: Plan }) {
    const { costs, currency, inputs, forecasts, intervals } = plan
    const { battery, grid } = inputs
    const timeZone = site.timezone
    const from = Date.parse(plan.starts_at)
    const to = Date.parse(plan.ends_at)
    const axis = { from, to, timeZone, hourly: false, forecast: true }
    const at = (interval: { starts_at: string }) =>
        Date.parse(interval.starts_at)
    const band = (name: "solar" | "load"): Band[] =>
        intervals.flatMap((interval) => {
            const low = interval[`${name}_low_kw`]
            const high = interval[`${name}_high_kw`]
            return low === null || high === null
                ? []
                : [{ at: at(interval), low, high }]
        })
    const unserved = costs.baseline.unserved_kwh
    return (
        <>
            <div className={page.section}>
                <div className={page.actions}>
                    <span className="font-medium">
                        {PLAN_STATUS[plan.status]}
                    </span>
                    <span className="text-text-secondary">
                        Vale de {siteDateTime(from, timeZone)} a{" "}
                        {siteDateTime(to, timeZone)} · Calculado em{" "}
                        {siteDateTime(plan.created_at, timeZone)}
                    </span>
                </div>
                <p className="max-w-[70ch]">
                    Recomendação simulada: aprovar registra a decisão e não
                    envia nenhum comando aos equipamentos.
                </p>
            </div>
            <Stats
                items={[
                    {
                        label: "Custo estimado",
                        value: money(costs.plan.total, currency),
                        note: savingText(plan),
                    },
                    {
                        label: "Compra da rede",
                        value: kwh(costs.plan.imported_kwh),
                        note: `${kwh(costs.baseline.imported_kwh)} no autoconsumo`,
                    },
                    {
                        label: "Venda para a rede",
                        value: kwh(costs.plan.exported_kwh),
                        note: `${kwh(costs.baseline.exported_kwh)} no autoconsumo`,
                    },
                ]}
            />
            <Section title="Qual estratégia custa menos">
                <CostBars
                    items={[
                        {
                            label: "Este plano",
                            value: costs.plan.total,
                            text: money(costs.plan.total, currency),
                            color: "var(--color-ink)",
                        },
                        {
                            label: "Autoconsumo: guardar a sobra solar e cobrir a falta, sem olhar o preço",
                            value: costs.baseline.total,
                            text: money(costs.baseline.total, currency),
                            color: "var(--color-border-control)",
                        },
                    ]}
                />
                <Note>
                    O custo é a compra menos a venda, mais o desgaste da
                    bateria, menos o valor da energia que ela ganhou no período.
                    Um custo negativo é receita. As duas estratégias usam a
                    mesma previsão.
                </Note>
                {unserved > 0.005 && (
                    <Note>
                        O autoconsumo deixaria {kwh(unserved)} do consumo sem
                        atender, o que não entra no custo dele.
                    </Note>
                )}
            </Section>
            <Section title="O que a bateria faz, e por quê">
                <Table<PlanStep>
                    label="Etapas do plano"
                    rows={planSteps(intervals)}
                    rowKey={(step) => String(step.from)}
                    columns={[
                        {
                            title: "Horário",
                            cell: ({ from, to }) => (
                                <span className="tabular-nums">
                                    {siteTime(from, timeZone).slice(0, 5)} a{" "}
                                    {siteTime(to, timeZone)}
                                </span>
                            ),
                        },
                        {
                            title: "Bateria",
                            cell: ({ reason, battery_kwh }) => (
                                <span className="font-medium tabular-nums">
                                    {reasonText(reason).action}
                                    {battery_kwh >= 0.005 &&
                                        ` ${kwh(battery_kwh)}`}
                                </span>
                            ),
                        },
                        {
                            title: "Motivo",
                            cell: ({ reason }) => reasonText(reason).why,
                        },
                        {
                            title: "SOC no fim",
                            cell: ({ soc_percent }) => (
                                <span className="tabular-nums">
                                    {percent(soc_percent)}
                                    <span className="md:hidden"> no fim</span>
                                </span>
                            ),
                        },
                    ]}
                />
            </Section>
            <Section title="Estado de carga (SOC) planejado">
                <LineChart
                    {...axis}
                    label="Estado de carga (SOC) planejado"
                    unit="%"
                    color="var(--color-battery)"
                    domain={[0, 100]}
                    points={[
                        { at: from, value: battery.soc_percent },
                        ...intervals.map((interval) => ({
                            at: at(interval) + INTERVAL_MS,
                            value: interval.soc_percent,
                        })),
                    ]}
                    limits={[
                        { label: "mín.", value: battery.min_soc_percent },
                        { label: "máx.", value: battery.max_soc_percent },
                    ]}
                />
            </Section>
            <Section title="Troca com a rede planejada">
                <LineChart
                    {...axis}
                    label="Troca com a rede planejada"
                    unit="kW"
                    color="var(--color-grid)"
                    points={intervals.map((interval) => ({
                        at: at(interval),
                        value: interval.grid_kw,
                    }))}
                    sides={{ positive: "Importando", negative: "Exportando" }}
                    zero
                />
            </Section>
            {(["solar", "load"] as const).map((name) => {
                const label =
                    name === "solar"
                        ? "Previsão de geração solar"
                        : "Previsão de consumo"
                return (
                    <Section key={name} title={label}>
                        <LineChart
                            {...axis}
                            label={label}
                            unit="kW"
                            color={`var(--color-${name})`}
                            points={intervals.map((interval) => ({
                                at: at(interval),
                                value: interval[`${name}_kw`],
                            }))}
                            band={band(name)}
                            zero
                        />
                        <Note>
                            {forecastText(forecasts[name])}
                            {forecasts[name].tested_days > 0 &&
                                " A faixa cobre 8 em cada 10 erros do teste."}
                        </Note>
                    </Section>
                )
            })}
            <Section title="Dados usados">
                <Details
                    items={[
                        ["SOC no início", percent(battery.soc_percent)],
                        [
                            "Leitura da bateria",
                            siteDateTime(battery.read_at, timeZone),
                        ],
                        [
                            "Capacidade",
                            `${kwh(battery.capacity_kwh)}, com SOH de ${percent(battery.soh_percent)}`,
                        ],
                        [
                            "Carga e descarga máximas",
                            `${kw(battery.max_charge_kw)} e ${kw(battery.max_discharge_kw)}`,
                        ],
                        [
                            "Eficiência de carga e descarga",
                            `${percent(battery.charge_efficiency_percent)} e ${percent(battery.discharge_efficiency_percent)}${battery.efficiency_assumed ? " (valor padrão onde falta no cadastro)" : ""}`,
                        ],
                        [
                            "Custo de desgaste",
                            priceText(battery.wear_cost_per_kwh, currency),
                        ],
                        [
                            "Limites da conexão",
                            `Importar ${kw(grid.import_limit_kw)}, exportar ${kw(grid.export_limit_kw)}`,
                        ],
                        [
                            "Valor da energia que sobra",
                            priceText(inputs.stored_price_per_kwh, currency),
                        ],
                        ["Versão do modelo", plan.model_version],
                    ]}
                />
            </Section>
        </>
    )
}

function History(props: {
    site: Site
    here: string
    plans: PlanSummary[]
    next: string | null
    older: boolean
}) {
    const { site, here, plans, next, older } = props
    return (
        <Section title="Planos aprovados e cancelados">
            {plans.length === 0 ? (
                <p>
                    {older
                        ? "Nenhum plano mais antigo."
                        : "Nenhum plano foi aprovado ou cancelado ainda."}
                </p>
            ) : (
                <ul className={page.list}>
                    {plans.map((plan) => (
                        <li key={plan.id} className={page.row}>
                            <span>
                                <Link
                                    href={`${here}?plan=${plan.id}`}
                                    className={page.name}
                                >
                                    Plano de{" "}
                                    {siteDateTime(
                                        plan.starts_at,
                                        site.timezone,
                                    )}
                                </Link>
                                <span className={page.secondary}>
                                    {PLAN_STATUS[plan.status]}
                                    {plan.status === "expired" &&
                                        " depois de aprovado"}
                                </span>
                            </span>
                            <span className={page.value}>
                                {money(plan.costs.plan.total, plan.currency)}
                                <span className={page.secondary}>
                                    {savingText(plan)}
                                </span>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {next && (
                <p>
                    <Link href={`${here}?after=${encodeURIComponent(next)}`}>
                        <LinkContent>Ver mais antigos</LinkContent>
                    </Link>
                </p>
            )}
        </Section>
    )
}
