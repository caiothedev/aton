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
} from "../../../../../../lib/summary.ts"
import {
    loadBars,
    loadLines,
    openPage,
    type EnergyPageProps,
} from "../../../../../../server/energy.ts"

export const metadata: Metadata = { title: "Rede elétrica" }

const ALLOWED: PeriodKind[] = ["day", "week", "month", "year"]

export default async function GridPage(props: EnergyPageProps) {
    const context = await openPage(props, ALLOWED)
    const { site, period, sources } = context
    const assets = sources.grid
    const [lines, bars] = await Promise.all([
        loadLines(assets, period),
        loadBars(context, [
            { assets, field: "energy_imported_kwh" },
            { assets, field: "energy_exported_kwh" },
        ]),
    ])
    const axis = { from: period.from, to: period.to, timeZone: site.timezone }
    const quality = lines
        ? ([
              ["Tensão", "V", lines.each("voltage_v", "voltage_avg_v")],
              [
                  "Frequência",
                  "Hz",
                  lines.each("frequency_hz", "frequency_avg_hz"),
              ],
          ] as const)
        : []
    return (
        <EnergyPage
            title="Rede elétrica"
            context={context}
            path="grid"
            allowed={ALLOWED}
            assets={assets}
            missing="Nenhuma conexão com a rede ou medidor cadastrado nesta instalação."
            hasData={anyData([lines?.power], bars.buckets)}
        >
            <Stats
                items={[
                    energyStat("Energia importada", bars.buckets, 0),
                    energyStat("Energia exportada", bars.buckets, 1),
                ]}
            />
            {lines && (
                <Section title="Potência">
                    <LineChart
                        {...axis}
                        label="Potência"
                        unit="kW"
                        color="var(--color-grid)"
                        points={lines.power}
                        hourly={lines.hourly}
                        sides={{
                            positive: "Importando",
                            negative: "Exportando",
                        }}
                        zero
                    />
                </Section>
            )}
            <Section title="Energia trocada com a rede">
                <BarChart
                    {...bars}
                    label="Energia trocada com a rede"
                    series={[
                        { name: "Importada", color: "var(--color-grid)" },
                        {
                            name: "Exportada",
                            color: "var(--color-grid)",
                            down: true,
                        },
                    ]}
                    timeZone={site.timezone}
                />
            </Section>
            {quality.flatMap(([name, unit, series]) =>
                assets.map((asset, index) => {
                    const points = series[index]
                    if (!lines || !points || !anyData([points])) return null
                    const label = assetLabel(name, asset, assets)
                    return (
                        <Section key={`${name}/${asset.id}`} title={label}>
                            <LineChart
                                {...axis}
                                label={label}
                                unit={unit}
                                color="var(--color-grid)"
                                points={points}
                                hourly={lines.hourly}
                            />
                        </Section>
                    )
                }),
            )}
        </EnergyPage>
    )
}
