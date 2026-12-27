import pg from "pg"
import type { Identity } from "./auth.ts"
import { isUnresponsive } from "./errors.ts"

export type Query = <Row extends pg.QueryResultRow>(
    sql: string,
    values?: unknown[],
) => Promise<Row[]>

export interface Database {
    /**
     * Executa `work` em uma transação que só alcança o que esta pessoa pode ver. É o
     * único acesso ao banco oferecido às rotas. O que mudar vai para a auditoria com
     * o usuário e o ID da requisição.
     */
    asUser<T>(
        request: { id: string; identity: Identity },
        work: (query: Query) => Promise<T>,
    ): Promise<T>
    ping(): Promise<void>
    close(): Promise<void>
}

export function connect(
    connectionString: string,
    onIdleError: (error: Error) => void,
): Database {
    const pool = new pg.Pool({
        connectionString,
        max: 10,
        connectionTimeoutMillis: 3_000,
        statement_timeout: 4_000,
        // O anterior depende do servidor; este vale quando ele não responde.
        query_timeout: 5_000,
        idle_in_transaction_session_timeout: 10_000,
        application_name: "aton-api",
    })
    // Conexões ociosas caem quando o banco reinicia; o pool abre outras.
    pool.on("error", onIdleError)

    return {
        async asUser({ id, identity }, work) {
            const client = await pool.connect()
            let broken: Error | undefined
            try {
                await client.query("BEGIN")
                // Local à transação: a conexão volta ao pool sem usuário.
                await client.query(
                    `SELECT set_config('app.user_id', sign_in($1, $2, $3, $4)::text, true),
                        set_config('app.request_id', $5, true)`,
                    [
                        identity.issuer,
                        identity.subject,
                        identity.email,
                        identity.name,
                        id,
                    ],
                )
                const result = await work(
                    async (sql, values) =>
                        (await client.query(sql, values)).rows,
                )
                await client.query("COMMIT")
                return result
            } catch (error) {
                if (error instanceof Error && isUnresponsive(error)) {
                    // Um ROLLBACK só esperaria de novo.
                    broken = error
                } else {
                    await client.query("ROLLBACK").catch((failure: Error) => {
                        broken = failure
                    })
                }
                throw error
            } finally {
                // Uma conexão que não desfez a transação é descartada.
                client.release(broken)
            }
        },
        async ping() {
            await pool.query("SELECT 1")
        },
        async close() {
            await pool.end()
        },
    }
}
