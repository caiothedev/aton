import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import * as schemas from "./schemas.ts"
import type { ServiceHealth, SystemHealth } from "./schemas.ts"

type Status = ServiceHealth["status"]
/** Nunca rejeita: não conseguir verificar já é a resposta. */
type Check = () => Promise<Status>
export type Checks = Record<Exclude<ServiceHealth["service"], "api">, Check>

export interface SystemMonitor {
    read(): Promise<SystemHealth>
}

/**
 * Os serviços se dão 2 segundos para conferir as próprias dependências. A folga evita
 * dar como parado quem só demora porque o banco caiu.
 */
const TIMEOUT_MS = 6_000
/** Várias pessoas com a página aberta custam uma verificação só. */
const REUSE_MS = 5_000

/** Um serviço que responde com erro está no ar, mas algo de que ele precisa não. */
export const httpCheck =
    (url: string): Check =>
    async () => {
        try {
            const response = await fetch(url, {
                signal: AbortSignal.timeout(TIMEOUT_MS),
            })
            await response.body?.cancel()
            return response.ok ? "ok" : "not_ready"
        } catch {
            return "unreachable"
        }
    }

export const databaseCheck =
    (ping: () => Promise<void>, timeoutMs = TIMEOUT_MS): Check =>
    async () => {
        let timer: NodeJS.Timeout | undefined
        const late = new Promise<Status>((resolve) => {
            timer = setTimeout(() => resolve("unreachable"), timeoutMs)
        })
        const answer = ping().then(
            (): Status => "ok",
            (): Status => "unreachable",
        )
        try {
            return await Promise.race([answer, late])
        } finally {
            clearTimeout(timer)
        }
    }

export function systemMonitor(
    checks: Checks,
    now: () => number = Date.now,
): SystemMonitor {
    let latest: { startedAt: number; result: Promise<SystemHealth> } | undefined

    async function check(): Promise<SystemHealth> {
        const others = await Promise.all(
            Object.entries(checks).map(async ([service, check]) => ({
                service: service as keyof Checks,
                status: await check(),
            })),
        )
        return {
            checked_at: new Date(now()).toISOString(),
            // Se esta resposta chega, a API responde.
            services: [{ service: "api", status: "ok" }, ...others],
        }
    }

    return {
        read() {
            if (!latest || now() - latest.startedAt >= REUSE_MS)
                latest = { startedAt: now(), result: check() }
            return latest.result
        },
    }
}

/** Não passa pelo banco, para continuar respondendo sem ele. */
export const healthRoutes: FastifyPluginAsyncTypebox<{
    monitor: SystemMonitor
}> = async (app, { monitor }) => {
    app.get(
        "/system/health",
        {
            schema: {
                summary: "Quais serviços da plataforma respondem",
                description:
                    "Vale para a plataforma inteira, não para uma organização. O resultado é reaproveitado por 5 segundos.",
                response: { 200: schemas.SystemHealth, ...schemas.failures },
            },
        },
        () => monitor.read(),
    )
}
