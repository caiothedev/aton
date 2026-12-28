import type { ServiceHealth, SystemHealth } from "@aton/api/schemas"
import { expect, test } from "vitest"
import { healthSummary } from "@/_lib/monitoring/health.ts"

const health = (
    changes: Partial<Record<ServiceHealth["service"], ServiceHealth["status"]>>,
): SystemHealth => ({
    checked_at: "2026-12-28T12:00:00.000Z",
    services: (["api", "redpanda", "telemetry-processor"] as const).map(
        (service) => ({ service, status: changes[service] ?? "ok" }),
    ),
})

test("a saúde do sistema se resume em uma frase", () => {
    expect(healthSummary(health({}))).toBe("Todos os serviços respondem")
    expect(healthSummary(health({ "telemetry-processor": "not_ready" }))).toBe(
        "Processador com problema",
    )
    expect(
        healthSummary(
            health({
                redpanda: "unreachable",
                "telemetry-processor": "not_ready",
            }),
        ),
    ).toBe("2 de 3 serviços com problema")
})
