import type { Metadata } from "next"
import { BarChart } from "../../../../../../components/bar-chart.tsx"
import {
    EnergyPage,
    Section,
    Stats,
} from "../../../../../../components/energy.tsx"
import { LineChart } from "../../../../../../components/line-chart.tsx"
import type { PeriodKind } from "../../../../../../lib/period.ts"
import {
    anyData,
    assetLabel,
    energyStat,
    peakStat,
} from "../../../../../../lib/summary.ts"
import {
    loadBars,
    loadLines,
    openPage,
    type EnergyPageProps,
} from "../../../../../../server/energy.ts"

export const metadata: Metadata = { title: "Geração solar" }

const ALLOWED: PeriodKind[] = ["day", "week", "month", "year"]

export default async function SolarPage(props: EnergyPageProps) {
    const context = await openPage(props, ALLOWED)
    const { site, period, sources } = context
    const assets = sources.solar
    const [lines, bars] = await Promise.all([
        loadLines(assets, period),
        loadBars(context, [{ assets, field: "energy_kwh" }]),
    ])
    const axis = { from: period.from, to: period.to, timeZone: site.timezone }
    const irradiance = lines?.each("irradiance_w_m2", "irradiance_avg_w_m2")
    return (
        <EnergyPage
            title="Geração solar"
            context={context}
            path="solar"
            allowed={ALLOWED}
            assets={assets}
            missing="Nenhum painel ou inversor solar cadastrado nesta instalação."
            hasData={anyData([lines?.power], bars.buckets)}
        >
            <Stats
                items={[
                    energyStat("Energia gerada", bars.buckets),
                    ...(lines
                        ? [
                              peakStat(
                                  "Pico de geração",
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
                        color="var(--color-solar)"
                        points={lines.power}
                        hourly={lines.hourly}
                        zero
                    />
                </Section>
            )}
            <Section title="Energia gerada">
                <BarChart
                    {...bars}
                    label="Energia gerada"
                    series={[
                        { name: "Energia gerada", color: "var(--color-solar)" },
                    ]}
                    timeZone={site.timezone}
                />
            </Section>
            {assets.map((asset, index) => {
                const points = irradiance?.[index]
                // Nem todo equipamento mede a irradiância.
                if (!lines || !points || !anyData([points])) return null
                const label = assetLabel("Irradiância", asset, assets)
                return (
                    <Section key={asset.id} title={label}>
                        <LineChart
                            {...axis}
                            label={label}
                            unit="W/m²"
                            color="var(--color-solar)"
                            points={points}
                            hourly={lines.hourly}
                            zero
                        />
                    </Section>
                )
            })}
        </EnergyPage>
    )
}
