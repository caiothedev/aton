"use client"

import type { Asset, AssetState, Site } from "@aton/api/schemas"
import { useMemo } from "react"
import { ASSET_TYPES } from "@/_lib/assets/state.ts"
import { Alerts } from "./alerts.tsx"
import { BatteryStatus } from "./battery.tsx"
import { EnergyFlow } from "./flow.tsx"
import { PageHeader, SimulatedLabel } from "@/_components/ui/layout/page.tsx"
import page from "@/_components/ui/layout/page.module.css"
import { Activity, Freshness } from "./reading.tsx"
import { ConnectionBanner, useSiteFeed } from "./site-feed.tsx"

export function Overview(props: {
    site: Site
    assets: Asset[]
    states: AssetState[]
    canAcknowledge: boolean
    serverNow: number
}) {
    const { site, assets, canAcknowledge } = props
    const { alerts, lost, heardAt, acknowledge, ...current } = useSiteFeed(
        site,
        props.states,
        props.serverNow,
    )
    const states = useMemo(
        () =>
            lost
                ? current.states.map((state) =>
                      state.status === "current"
                          ? { ...state, status: "stale" as const }
                          : state,
                  )
                : current.states,
        [lost, current.states],
    )
    const names = new Map(states.map((state) => [state.asset_id, state.name]))
    const configurations = new Map(
        assets.map((asset) => [asset.id, asset.configuration]),
    )
    const batteries = states.filter(({ type }) => type === "BATTERY_SYSTEM")

    return (
        <>
            <ConnectionBanner
                lost={lost}
                heardAt={heardAt}
                timeZone={site.timezone}
            />
            <PageHeader title="Visão geral">
                <span>{site.name}</span>
                <span>Agora, no fuso {site.timezone}</span>
                <SimulatedLabel />
            </PageHeader>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] [&_h2]:focus:outline-none">
                <section className={page.section}>
                    <h2>Fluxo de energia</h2>
                    <EnergyFlow states={states} />
                </section>
                <section className={page.section}>
                    <Alerts
                        title="Alertas"
                        alerts={alerts}
                        lost={lost}
                        names={names}
                        timeZone={site.timezone}
                        acknowledge={canAcknowledge ? acknowledge : undefined}
                    />
                </section>
            </div>
            {batteries.length > 0 && (
                <section className={page.section}>
                    <h2>{batteries.length > 1 ? "Baterias" : "Bateria"}</h2>
                    <div>
                        {batteries.map((state) => (
                            <BatteryStatus
                                key={state.asset_id}
                                state={state}
                                configuration={
                                    configurations.get(state.asset_id) ?? {}
                                }
                                timeZone={site.timezone}
                            />
                        ))}
                    </div>
                </section>
            )}
            <section className={page.section}>
                <h2>Equipamentos</h2>
                <ul className={page.list}>
                    {states.map((state) => (
                        <li key={state.asset_id} className={page.row}>
                            <span className={page.name}>
                                {state.name}
                                <span className={page.secondary}>
                                    {ASSET_TYPES[state.type]}
                                </span>
                            </span>
                            <span className={page.value}>
                                <Activity state={state} />
                                <Freshness
                                    occurredAt={state.occurred_at}
                                    timeZone={site.timezone}
                                    limit={{ status: state.status }}
                                />
                            </span>
                        </li>
                    ))}
                </ul>
            </section>
        </>
    )
}
