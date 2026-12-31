import { createHash, timingSafeEqual } from "node:crypto"
import { createServer, type Server } from "node:http"
import { collectDefaultMetrics, Gauge, Histogram, register } from "prom-client"

const duration = new Histogram({
    name: "aton_api_request_duration_seconds",
    help: "Time to answer each HTTP request.",
    labelNames: ["method", "route", "status"],
    buckets: [0.002, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
})

export const observeRequest = (
    method: string,
    route: string,
    status: number,
    seconds: number,
) => duration.observe({ method, route, status }, seconds)

export const openStreams = new Gauge({
    name: "aton_api_streams_open",
    help: "Real-time connections open right now.",
})

const digest = (value: string) => createHash("sha256").update(value).digest()

/**
 * /healthz, /readyz e /metrics, em uma porta que não é a da API pública. As métricas
 * mostram o uso do sistema e pedem `token`; as verificações, que só dizem se ele está no
 * ar, não.
 */
export function operationsServer(
    ready: () => Promise<void>,
    onNotReady: (error: unknown) => void,
    token: string,
): Server {
    collectDefaultMetrics()
    const expected = digest(`Bearer ${token}`)
    return createServer(async (request, response) => {
        switch (request.url) {
            case "/healthz":
                return response.end()
            case "/readyz":
                try {
                    await ready()
                } catch (error) {
                    onNotReady(error)
                    response.statusCode = 503
                }
                return response.end()
            case "/metrics":
                if (
                    !timingSafeEqual(
                        digest(request.headers.authorization ?? ""),
                        expected,
                    )
                ) {
                    response.statusCode = 401
                    response.setHeader("www-authenticate", "Bearer")
                    return response.end()
                }
                response.setHeader("content-type", register.contentType)
                return response.end(await register.metrics())
            default:
                response.statusCode = 404
                return response.end()
        }
    })
}
