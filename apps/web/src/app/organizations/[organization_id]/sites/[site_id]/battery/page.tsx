import type { Metadata } from "next"
import {
    EnergyPage,
    Note,
    Section,
    Stats,
} from "../../../../../../components/energy.tsx"
import { LineChart } from "../../../../../../components/line-chart.tsx"
import { celsius, percent, siteDateTime } from "../../../../../../lib/format.ts"
import type { PeriodKind } from "../../../../../../lib/period.ts"
import { extreme, type Point } from "../../../../../../lib/series.ts"
import { anyData, assetLabel } from "../../../../../../lib/summary.ts"
import {
    loadLines,
    openPage,
    type EnergyPageProps,
} from "../../../../../../server/energy.ts"

export const metadata: Metadata = { title: "Bateria" }

// Um ano de médias por hora não cabe em uma linha legível.
const ALLOWED: PeriodKind[] = ["day", "week", "month"]

export default async function BatteryPage(props: EnergyPageProps) {
    const context = await openPage(props, ALLOWED)
    const { site, period, sources } = context
    const assets = sources.battery
    const lines = await loadLines(assets, period)
    const socs = lines?.each("soc_percent", "soc_avg_percent") ?? []
    const temperatures = lines?.each("temperature_c", "temperature_avg_c") ?? []
    const hourly = lines?.hourly ?? false
    const axis = {
        from: period.from,
        to: period.to,
        timeZone: site.timezone,
        hourly,
    }
    const stat = (
        label: string,
        series: Point[][],
        pick: "min" | "max",
        format: (value: number) => string,
    ) => {
        const found = extreme(
            series.flatMap((points) => extreme(points, pick) ?? []),
            pick,
        )
        return {
            label: hourly ? `${label} (média da hora)` : label,
            value: found?.value == null ? null : format(found.value),
            note: found ? siteDateTime(found.at, site.timezone) : undefined,
        }
    }
    return (
        <EnergyPage
            title="Bateria"
            context={context}
            path="battery"
            allowed={ALLOWED}
            assets={assets}
            missing="Nenhuma bateria cadastrada nesta instalação."
            hasData={anyData([...socs, ...temperatures, lines?.power])}
        >
            <Stats
                items={[
                    stat("Menor SOC", socs, "min", percent),
                    stat("Maior SOC", socs, "max", percent),
                    stat("Maior temperatura", temperatures, "max", celsius),
                ]}
            />
            {assets.map((asset, index) => {
                const label = assetLabel("Estado de carga (SOC)", asset, assets)
                const { min_soc_percent, max_soc_percent } = asset.configuration
                return (
                    <Section key={asset.id} title={label}>
                        <LineChart
                            {...axis}
                            label={label}
                            unit="%"
                            color="var(--color-battery)"
                            points={socs[index] ?? []}
                            domain={[0, 100]}
                            limits={[
                                { label: "mín.", value: min_soc_percent },
                                { label: "máx.", value: max_soc_percent },
                            ].flatMap(({ label, value }) =>
                                value === undefined ? [] : [{ label, value }],
                            )}
                        />
                    </Section>
                )
            })}
            <Section title="Potência">
                <LineChart
                    {...axis}
                    label="Potência"
                    unit="kW"
                    color="var(--color-battery)"
                    points={lines?.power ?? []}
                    sides={{
                        positive: "Carregando",
                        negative: "Descarregando",
                    }}
                    zero
                />
            </Section>
            {assets.map((asset, index) => {
                const label = assetLabel("Temperatura", asset, assets)
                const { max_temperature_c } = asset.configuration
                return (
                    <Section key={asset.id} title={label}>
                        <LineChart
                            {...axis}
                            label={label}
                            unit="°C"
                            color="var(--color-battery)"
                            points={temperatures[index] ?? []}
                            limits={
                                max_temperature_c === undefined
                                    ? []
                                    : [
                                          {
                                              label: "máx.",
                                              value: max_temperature_c,
                                          },
                                      ]
                            }
                        />
                    </Section>
                )
            })}
            <Note>
                Os limites mostrados são os configurados hoje, mesmo em períodos
                anteriores.
            </Note>
        </EnergyPage>
    )
}
