import type { Metadata } from "next"
import { BarChart } from "../../../../../../components/bar-chart.tsx"
import {
    EnergyPage,
    Note,
    Section,
    Stats,
} from "../../../../../../components/energy.tsx"
import type { PeriodKind } from "../../../../../../lib/period.ts"
import { anyData, energyStat } from "../../../../../../lib/summary.ts"
import {
    loadBars,
    openPage,
    type EnergyPageProps,
} from "../../../../../../server/energy.ts"

export const metadata: Metadata = { title: "Histórico" }

// O primeiro é o padrão.
const ALLOWED: PeriodKind[] = ["week", "month", "year"]

export default async function HistoryPage(props: EnergyPageProps) {
    const context = await openPage(props, ALLOWED)
    const { site, sources } = context
    const { solar, grid, load, battery } = sources
    const [origin, destination] = await Promise.all([
        loadBars(context, [
            { assets: solar, field: "energy_kwh" },
            { assets: grid, field: "energy_imported_kwh" },
        ]),
        loadBars(context, [
            { assets: load, field: "energy_kwh" },
            { assets: grid, field: "energy_exported_kwh" },
        ]),
    ])
    // A mesma escala nos dois gráficos, para compará-los com os olhos.
    const max = Math.max(
        ...[...origin.buckets, ...destination.buckets].map(({ values }) =>
            values.reduce<number>((sum, value) => sum + (value ?? 0), 0),
        ),
    )
    return (
        <EnergyPage
            title="Histórico"
            context={context}
            path="history"
            allowed={ALLOWED}
            assets={[...solar, ...grid, ...load]}
            missing="Nenhum equipamento que meça energia cadastrado nesta instalação."
            hasData={anyData([], [...origin.buckets, ...destination.buckets])}
        >
            <Stats
                items={[
                    energyStat("Geração solar", origin.buckets, 0),
                    energyStat("Importada da rede", origin.buckets, 1),
                    energyStat("Consumo", destination.buckets, 0),
                    energyStat("Exportada para a rede", destination.buckets, 1),
                ]}
            />
            <Section title="De onde veio a energia">
                <BarChart
                    {...origin}
                    label="De onde veio a energia"
                    series={[
                        { name: "Geração solar", color: "var(--color-solar)" },
                        {
                            name: "Importada da rede",
                            color: "var(--color-grid)",
                        },
                    ]}
                    timeZone={site.timezone}
                    max={max}
                />
            </Section>
            <Section title="Para onde foi a energia">
                <BarChart
                    {...destination}
                    label="Para onde foi a energia"
                    series={[
                        { name: "Consumo", color: "var(--color-load)" },
                        {
                            name: "Exportada para a rede",
                            color: "var(--color-grid)",
                        },
                    ]}
                    timeZone={site.timezone}
                    max={max}
                />
            </Section>
            {battery.length > 0 && (
                <Note>
                    A bateria não informa energia, só potência. Por isso, o que
                    ela guardou ou devolveu aparece como diferença entre os dois
                    gráficos, junto com as perdas.
                </Note>
            )}
        </EnergyPage>
    )
}
