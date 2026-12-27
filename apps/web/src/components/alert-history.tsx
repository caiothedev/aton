"use client"

import type { Alert, Site } from "@aton/api/schemas"
import { useRouter } from "next/navigation"
import { alertOutcome } from "../lib/alerts.ts"
import { AlertItem } from "./alerts.tsx"
import styles from "./alerts.module.css"
import { acknowledgeAlert } from "./site-feed.tsx"

export function AlertHistory(props: {
    site: Site
    alerts: Alert[]
    /** Nomes por ID. */
    assets: Record<string, string>
    people: Record<string, string>
    canAcknowledge: boolean
}) {
    const { site, alerts, assets, people, canAcknowledge } = props
    const router = useRouter()
    return (
        <ul className={styles.list}>
            {alerts.map((alert) => (
                <AlertItem
                    key={alert.id}
                    alert={alert}
                    name={assets[alert.asset_id] ?? alert.asset_id}
                    timeZone={site.timezone}
                    outcome={alertOutcome(
                        alert,
                        site.timezone,
                        (user) => people[user] ?? "quem já saiu da organização",
                    )}
                    acknowledge={
                        canAcknowledge
                            ? async () => {
                                  await acknowledgeAlert(
                                      site.organization_id,
                                      alert.id,
                                  )
                                  router.refresh()
                              }
                            : undefined
                    }
                />
            ))}
        </ul>
    )
}
