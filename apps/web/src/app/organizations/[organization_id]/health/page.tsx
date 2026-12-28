import type { Metadata } from "next"
import { Clock } from "@/_components/ui/common/now.tsx"
import { SystemHealthView } from "@/_components/ui/monitoring/system-health.tsx"
import { api } from "@/_server/api.ts"

export const metadata: Metadata = { title: "Saúde do sistema" }

export default async function HealthPage() {
    const health = await api.systemHealth()

    return (
        <Clock serverNow={Date.now()}>
            <SystemHealthView initial={health} />
        </Clock>
    )
}
