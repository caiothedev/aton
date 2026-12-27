import { setTimeout as sleep } from "node:timers/promises"
import pg from "pg"

export interface ChangeFeed {
    /** Começa a ouvir o banco e volta a tentar quando a conexão cai. */
    start(): void
    /** Chama `wake` quando algo muda na instalação. Devolve como parar. */
    watch(
        site: { organization_id: string; site_id: string },
        wake: () => void,
    ): () => void
    close(): Promise<void>
}

const RETRY_MS = 1_000

/** Avisos do banco sobre instalações que mudaram, por uma conexão própria. */
export function changeFeed(
    connectionString: string,
    onError: (error: unknown) => void,
): ChangeFeed {
    const watchers = new Map<string, Set<() => void>>()
    const closing = new AbortController()
    let client: pg.Client | undefined

    async function listen() {
        client = new pg.Client({
            connectionString,
            connectionTimeoutMillis: 3_000,
            keepAlive: true,
            application_name: "aton-api-changes",
        })
        const ended = new Promise<void>((resolve) =>
            client?.once("end", resolve),
        )
        client.on("error", onError)
        client.on("notification", ({ payload = "" }) => {
            for (const wake of watchers.get(payload) ?? []) wake()
        })
        await client.connect()
        await client.query("LISTEN site_changes")
        // O que mudou enquanto não havia conexão não foi avisado.
        for (const group of watchers.values()) for (const wake of group) wake()
        await ended
    }

    async function keepListening() {
        while (!closing.signal.aborted) {
            try {
                await listen()
            } catch (error) {
                if (!closing.signal.aborted) onError(error)
                await client?.end().catch(() => {})
            }
            await sleep(RETRY_MS, undefined, { signal: closing.signal }).catch(
                () => {},
            )
        }
    }
    let listening: Promise<void> | undefined

    return {
        start() {
            listening ??= keepListening()
        },
        watch({ organization_id, site_id }, wake) {
            const site = `${organization_id}/${site_id}`
            const group = watchers.get(site) ?? new Set()
            watchers.set(site, group.add(wake))
            return () => {
                group.delete(wake)
                if (group.size === 0 && watchers.get(site) === group)
                    watchers.delete(site)
            }
        },
        async close() {
            closing.abort()
            await client?.end().catch(() => {})
            await listening
        },
    }
}
