import { afterAll, beforeAll, expect, test } from "vitest"
import pg from "pg"
import { backup, load, swap } from "../../scripts/lib/backup.mjs"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { battery, device, publish } from "./equipment.js"
import { organizationOf, signIn, type Person } from "./people.js"

const { target, database } = currentStack()
let ana: Person
let db: pg.Pool

const connect = (name = "aton") => {
    const pool = new pg.Pool({ ...database, database: name })
    // A troca derruba as conexões.
    pool.on("error", () => {})
    return pool
}
beforeAll(async () => {
    ana = await signIn("ana")
    db = connect()
})
afterAll(() => db.end())

/** Linhas de cada tabela, menos as que ficam de fora do backup. */
async function contents(pool: pg.Pool): Promise<Record<string, number>> {
    const { rows } = await pool.query<{ name: string }>(
        `SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables
        WHERE schemaname IN ('public', 'auth')
            AND tablename NOT IN ('rate_limits', 'sessions', 'verifications')`,
    )
    const counts = await Promise.all(
        [...rows.map(({ name }) => name), "battery_hourly"].map(
            async (name) => {
                const found = await pool.query(
                    `SELECT count(*)::int AS count FROM ${name}`,
                )
                return [name, found.rows[0].count] as const
            },
        ),
    )
    return Object.fromEntries(counts.toSorted())
}

const reading = async (pool: pg.Pool, id: string) =>
    (
        await pool.query("SELECT 1 FROM battery_readings WHERE event_id = $1", [
            id,
        ])
    ).rowCount

test("o backup volta inteiro, e a telemetria posterior a ele é reprocessada", async () => {
    const source = await device("battery_001")
    const before = battery(Date.now() - 60_000, 50)
    await publish(db, source, before)
    const expected = await contents(db)
    const file = await backup(target)
    expect(file).toMatch(/^aton-\d{8}T\d{6}Z\.dump$/)

    // Depois do backup: uma leitura e um cadastro.
    const after = battery(Date.now(), 51)
    await publish(db, source, after)
    const late = await organizationOf(ana)

    await load(target, file)
    const copy = connect("aton_restored")
    // O banco em uso continua atendendo enquanto a cópia é carregada.
    expect(await reading(db, after.event_id)).toBe(1)
    // Outros serviços podem escrever entre a contagem e o backup; nada pode faltar.
    const restored = await contents(copy)
    expect(Object.keys(restored)).toEqual(Object.keys(expected))
    for (const [table, count] of Object.entries(expected))
        expect(restored[table], table).toBeGreaterThanOrEqual(count)
    expect(await reading(copy, before.event_id)).toBe(1)
    expect(await reading(copy, after.event_id)).toBe(0)
    await copy.end()

    const previous = await swap(target, file)
    // Entrar de novo prova as contas, a chave que assina os tokens e as permissões.
    const again = await signIn("ana")
    expect(again.id).toBe(ana.id)
    const state = await again.call("GET", `${source.path}/state`)
    expect(state.status).toBe(200)
    // O cadastro feito depois do backup se perde; a leitura volta pelo Redpanda.
    expect((await again.call("GET", `/organizations/${late}`)).status).toBe(404)
    await expect
        .poll(() => reading(db, after.event_id), { timeout: 30_000 })
        .toBe(1)
    // E o fluxo continua: conexão, gravação e particionamento.
    await publish(db, source, battery(Date.now(), 52))

    const old = connect(previous)
    expect(await reading(old, after.event_id)).toBe(1)
    await old.end()
    await db.query(`DROP DATABASE ${previous} WITH (FORCE)`)
}, 240_000)
