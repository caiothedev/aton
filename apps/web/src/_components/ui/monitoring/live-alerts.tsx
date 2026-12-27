"use client"

import type { AssetState, Site } from "@aton/api/schemas"
import { Alerts } from "./alerts.tsx"
import page from "@/_components/ui/layout/page.module.css"
import { ConnectionBanner, useSiteFeed } from "./site-feed.tsx"

/** Os alertas que ainda pedem atenção, em tempo real. */
export function LiveAlerts(props: {
    site: Site
    states: AssetState[]
    canAcknowledge: boolean
    serverNow: number
}) {
    const { site, states, canAcknowledge, serverNow } = props
    const feed = useSiteFeed(site, states, serverNow)
    return (
        <>
            <ConnectionBanner
                lost={feed.lost}
                heardAt={feed.heardAt}
                timeZone={site.timezone}
            />
            <section className={page.section}>
                <Alerts
                    title="Pendentes"
                    alerts={feed.alerts}
                    lost={feed.lost}
                    names={
                        new Map(
                            feed.states.map((state) => [
                                state.asset_id,
                                state.name,
                            ]),
                        )
                    }
                    timeZone={site.timezone}
                    acknowledge={canAcknowledge ? feed.acknowledge : undefined}
                />
            </section>
        </>
    )
}
