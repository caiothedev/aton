import { Readable } from "node:stream"
import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import { requireSite } from "./access.ts"
import { ALERT } from "./alerts.ts"
import type { ChangeFeed } from "./changes.ts"
import type { Database } from "./database.ts"
import { ApiError } from "./errors.ts"
import { openStreams } from "./metrics.ts"
import * as schemas from "./schemas.ts"
import type { Alert, AssetState } from "./schemas.ts"
import { STATE } from "./telemetry.ts"

/** Intervalo mínimo entre envios: várias mudanças seguidas viram uma leitura só. */
const REFRESH_MS = 1_000
/**
 * Releitura sem aviso. Um equipamento fica atrasado só porque o tempo passou, e o
 * usuário pode ter perdido o acesso. Também cobre um aviso perdido.
 */
const RECHECK_MS = 10_000

const MAX_STREAMS = 200
const MAX_STREAMS_PER_USER = 10

interface Snapshot {
    states: AssetState[]
    alerts: Alert[]
}

const message = (event: string, data: object) =>
    `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`

/** Transforma leituras completas em mensagens só com o que mudou. */
export function differ() {
    const sent = new Map<string, string>()
    const alerts = new Set<string>()
    const changed = (id: string, event: string, data: object) => {
        const text = message(event, data)
        if (sent.get(id) === text) return ""
        sent.set(id, text)
        return text
    }
    return {
        /** Alertas que o cliente já conhece e que ainda podem mudar. */
        followed: () => [...alerts],
        next({ states, alerts: current }: Snapshot): string {
            let text = ""
            for (const state of states)
                text += changed(`state/${state.asset_id}`, "state", state)
            for (const alert of current) {
                text += changed(`alert/${alert.id}`, "alert", alert)
                alerts.add(alert.id)
                if (alert.resolved_at && alert.acknowledged_at) {
                    alerts.delete(alert.id)
                    sent.delete(`alert/${alert.id}`)
                }
            }
            return text
        },
    }
}

export const streamRoutes: FastifyPluginAsyncTypebox<{
    database: Database
    changes: ChangeFeed
}> = async (app, { database, changes }) => {
    const closing = new AbortController()
    // Sem isto, encerrar a API esperaria os clientes desconectarem.
    app.addHook("preClose", async () => closing.abort())

    const open = new Map<string, number>()
    let total = 0
    function reserve(user: string) {
        const mine = open.get(user) ?? 0
        if (mine >= MAX_STREAMS_PER_USER || total >= MAX_STREAMS)
            throw new ApiError(
                429,
                "too_many_streams",
                "Há conexões em tempo real demais; feche alguma ou tente mais tarde",
            )
        open.set(user, mine + 1)
        openStreams.set(++total)
        return () => {
            const left = (open.get(user) ?? 1) - 1
            if (left > 0) open.set(user, left)
            else open.delete(user)
            openStreams.set(--total)
        }
    }

    app.get(
        "/organizations/:organization_id/sites/:site_id/stream",
        {
            schema: {
                summary: "Estado e alertas de uma instalação em tempo real",
                description:
                    "Server-Sent Events. Começa com o estado de cada equipamento (`state`) e os alertas não resolvidos ou críticos ainda não reconhecidos (`alert`), seguidos de `ready`. Depois, envia cada um de novo quando muda, ou `ping` a cada 10 segundos sem mudança. O corpo é o mesmo das rotas `state` e `alerts`. Quando o token vence, envia `token_expired` e fecha; reconecte com um novo. Toda conexão recomeça do estado completo.",
                produces: ["text/event-stream"],
                params: schemas.SitePath,
                response: schemas.failures,
            },
        },
        async (request, reply) => {
            const { id, identity, params, log } = request
            const release = reserve(`${identity.issuer} ${identity.subject}`)
            const disconnected = new AbortController()
            const signal = AbortSignal.any([
                closing.signal,
                disconnected.signal,
            ])

            const updates = differ()
            const read = async () =>
                updates.next(
                    await database.asUser({ id, identity }, async (query) => {
                        // A cada leitura: o acesso pode ter sido retirado.
                        await requireSite(query, params)
                        const site = [params.organization_id, params.site_id]
                        const rows = await query<Alert & { cursor?: string }>(
                            `${ALERT} AND site_id = $2
                                AND (resolved_at IS NULL OR id = ANY($3::uuid[])
                                    OR (severity = 'critical' AND acknowledged_at IS NULL))
                            ORDER BY opened_at, id`,
                            [...site, updates.followed()],
                        )
                        return {
                            states: await query<AssetState>(
                                `${STATE} ORDER BY a.id`,
                                site,
                            ),
                            alerts: rows.map(
                                ({ cursor: _, ...alert }) => alert,
                            ),
                        }
                    }),
                )

            let pending = false
            let wake = () => {}
            const stop = changes.watch(params, () => {
                pending = true
                wake()
            })
            const end = () => {
                disconnected.abort()
                stop()
                release()
            }
            // Vale para qualquer fim: resposta completa, erro ou cliente que saiu.
            if (reply.raw.closed) end()
            else reply.raw.once("close", end)

            /** Espera o tempo passar, o fim da conexão ou, se pedido, uma mudança. */
            const wait = (ms: number, untilChange: boolean) =>
                new Promise<void>((resolve) => {
                    const done = () => {
                        clearTimeout(timer)
                        signal.removeEventListener("abort", done)
                        wake = () => {}
                        resolve()
                    }
                    const timer = setTimeout(done, ms)
                    signal.addEventListener("abort", done, { once: true })
                    if (untilChange) wake = done
                    if (signal.aborted || (untilChange && pending)) done()
                })
            const remaining = () => identity.expires_at - Date.now()

            async function* follow(first: string) {
                try {
                    yield `retry: 2000\n\n${first}${message("ready", {})}`
                    while (!signal.aborted) {
                        await wait(Math.min(REFRESH_MS, remaining()), false)
                        await wait(
                            Math.min(RECHECK_MS - REFRESH_MS, remaining()),
                            true,
                        )
                        if (signal.aborted) return
                        if (remaining() <= 0) {
                            yield message("token_expired", {})
                            return
                        }
                        pending = false
                        // Mantém a conexão viva em proxies e deixa o cliente notar
                        // que ela parou.
                        yield (await read()) || message("ping", {})
                    }
                } catch (error) {
                    // O status já foi enviado. O cliente reconecta e recebe o erro.
                    if (!signal.aborted)
                        log.warn({ err: error }, "stream interrupted")
                }
            }

            const first = await read()
            return reply
                .headers({
                    "content-type": "text/event-stream",
                    "cache-control": "no-store",
                    "x-accel-buffering": "no",
                    // Reaproveitado, o socket atrasaria o encerramento da API.
                    connection: "close",
                })
                .send(Readable.from(follow(first)) as never)
        },
    )
}
