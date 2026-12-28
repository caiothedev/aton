import type { Metadata } from "next"
import { BarChart } from "@/_components/ui/charts/bar-chart.tsx"
import { EnergyPage, Section, Stats } from "@/_components/ui/energy/energy.tsx"
import { LineChart } from "@/_components/ui/charts/line-chart.tsx"
import type { PeriodKind } from "@/_lib/energy/period.ts"
import { anyData, energyStat, peakStat } from "@/_lib/energy/summary.ts"
import {
    loadBars,
    loadLines,
    openPage,
    type EnergyPageProps,
} from "@/_server/energy.ts"

export const metadata: Metadata = { title: "Consumo" }

const ALLOWED: PeriodKind[] = ["day", "week", "month", "year"]

export default async function ConsumptionPage(props: EnergyPageProps) {
    const context = await openPage(props, ALLOWED)
    const { site, period, sources } = context
    const assets = sources.load
    const [lines, bars] = await Promise.all([
        loadLines(assets, period),
        loadBars(context, [{ assets, field: "energy_kwh" }]),
    ])
    const axis = { from: period.from, to: period.to, timeZone: site.timezone }

    return (
        <EnergyPage
            title="Consumo"
            context={context}
            path="consumption"
            allowed={ALLOWED}
            assets={assets}
            missing="Nenhum equipamento de consumo cadastrado nesta instalação."
            hasData={anyData([lines?.power], bars.buckets)}
        >
            <Stats
                items={[
                    energyStat("Energia consumida", bars.buckets),
                    ...(lines
                        ? [
                              peakStat(
                                  "Pico de consumo",
                                  lines.power,
                                  lines.hourly,
                                  site.timezone,
                              ),
                          ]
                        : []),
                ]}
            />
            {lines && (
                <Section title="Potência">
                    <LineChart
                        {...axis}
                        label="Potência"
                        unit="kW"
                        color="var(--color-load)"
                        points={lines.power}
                        hourly={lines.hourly}
                        zero
                    />
                </Section>
            )}
            <Section title="Energia consumida">
                <BarChart
                    {...bars}
                    label="Energia consumida"
                    series={[
                        {
                            name: "Energia consumida",
                            color: "var(--color-load)",
                        },
                    ]}
                    timeZone={site.timezone}
                />
            </Section>
        </EnergyPage>
    )
}
