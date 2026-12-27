import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { setTimeout as sleep } from "node:timers/promises"
import { promisify } from "node:util"
import { Ajv2020 } from "ajv/dist/2020.js"
import addFormats from "ajv-formats"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { battery, device, publish, registry, send } from "./equipment.js"
import { signIn, type Person } from "./people.js"

const run = promisify(execFile)
const { read: env, target, database } = currentStack()

async function compose(...args: string[]): Promise<string> {
    const { stdout } = await run(
        "docker",
        ["compose", ...target.compose, ...args],
        { cwd: target.cwd, env: target.env, maxBuffer: 64 * 1024 * 1024 },
    )
    return stdout
}

const ajv = new Ajv2020()
addFormats.default(ajv)
const isAlertEvent = ajv.compile(
    JSON.parse(
        readFileSync(
            new URL(
                "../../packages/contracts/schemas/alert-event.v1.schema.json",
                import.meta.url,
            ),
            "utf8",
        ),
    ),
)

let ana: Person
let bruno: Person
let db: pg.Pool

beforeAll(async () => {
    ;[ana, bruno] = await Promise.all([signIn("ana"), signIn("bruno")])
    db = new pg.Pool(database)
    db.on("error", () => {})
})
afterAll(() => db.end())

const alertsOf = async (organization: string, search = "") =>
    (await ana.call("GET", `/organizations/${organization}/alerts?${search}`))
        .body.items as any[]

/** Espera o alerta mais novo da organização chegar a um estado. */
async function alertWith(organization: string, status: string) {
    await expect
        .poll(async () => (await alertsOf(organization))[0]?.status, {
            timeout: 20_000,
        })
        .toBe(status)
    return (await alertsOf(organization))[0]
}

/** Eventos publicados sobre um alerta, na ordem do tópico. */
async function eventsOf(alert: string): Promise<any[]> {
    const output = await compose(
        ...["exec", "-T", "redpanda", "rpk", "topic", "consume"],
        ...["alert.events", "-o", ":end", "-f", "%v\\n"],
    )
    return output
        .split("\n")
        .filter((line) => line.includes(alert))
        .map((line) => JSON.parse(line))
}

/** Bateria de Ana que não deve ficar abaixo de 20% de carga. */
async function limitedBattery() {
    const source = await device("battery_001")
    await ana.call("PATCH", source.path, {
        configuration: { min_soc_percent: 20 },
    })
    return source
}

describe("ciclo de um alerta", () => {
    test("abre uma vez, é reconhecido, se resolve e publica cada passo", async () => {
        const source = await limitedBattery()
        const { organization } = source
        await publish(db, source, battery(Date.now(), 12))
        const alert = await alertWith(organization, "open")
        expect(alert).toMatchObject({
            asset_id: "battery_001",
            rule: "soc_out_of_range",
            severity: "warning",
            details: { soc_percent: 12, min_soc_percent: 20 },
            acknowledged_by: null,
            resolved_at: null,
        })

        const path = `/organizations/${organization}/alerts/${alert.id}`
        const acknowledge = (person: Person) =>
            person.call("PUT", `${path}/acknowledgement`)
        expect((await bruno.call("GET", path)).status).toBe(404)
        expect((await acknowledge(bruno)).status).toBe(404)
        const member = `/organizations/${organization}/members/${bruno.id}`
        await ana.call("PUT", member, { role: "viewer" })
        expect((await bruno.call("GET", path)).status).toBe(200)
        expect((await acknowledge(bruno)).status).toBe(403)
        await ana.call("PUT", member, { role: "operator" })
        const acknowledged = await acknowledge(bruno)
        expect(acknowledged.body).toMatchObject({
            status: "acknowledged",
            acknowledged_by: bruno.id,
        })
        // Vale o primeiro reconhecimento.
        expect((await acknowledge(ana)).body).toEqual(acknowledged.body)

        await publish(db, source, battery(Date.now(), 11))
        await sleep(2_500)
        expect(await alertsOf(organization)).toHaveLength(1)

        await publish(db, source, battery(Date.now(), 60))
        const resolved = await alertWith(organization, "resolved")
        expect(resolved).toMatchObject({
            id: alert.id,
            acknowledged_by: bruno.id,
        })

        await expect
            .poll(async () => (await eventsOf(alert.id)).length, {
                timeout: 20_000,
            })
            .toBe(3)
        const events = await eventsOf(alert.id)
        for (const event of events)
            expect(
                isAlertEvent(event),
                JSON.stringify(isAlertEvent.errors),
            ).toBe(true)
        expect(
            events.map(({ event_type, payload }) => [
                event_type,
                payload.status,
            ]),
        ).toEqual([
            ["alert.opened", "open"],
            ["alert.acknowledged", "acknowledged"],
            ["alert.resolved", "resolved"],
        ])
        expect(new Set(events.map((event) => event.event_id)).size).toBe(3)

        const audit = await ana.call(
            "GET",
            `/organizations/${organization}/audit-events?limit=1`,
        )
        expect(audit.body.items[0]).toMatchObject({
            action: "alert.updated",
            target: alert.id,
            user_id: bruno.id,
        })
    })

    test("um valor que oscila no limite não abre vários alertas", async () => {
        const source = await limitedBattery()
        await publish(db, source, battery(Date.now(), 19))
        const { id } = await alertWith(source.organization, "open")
        for (const soc of [21, 19, 21, 19]) {
            await publish(db, source, battery(Date.now(), soc))
            await sleep(1_100)
        }
        await sleep(2_000)
        expect(await alertsOf(source.organization)).toMatchObject([
            { id, status: "open" },
        ])
    })

    test("retirar o limite resolve o alerta", async () => {
        const source = await limitedBattery()
        await publish(db, source, battery(Date.now(), 5))
        await alertWith(source.organization, "open")
        await ana.call("PATCH", source.path, { configuration: {} })
        await alertWith(source.organization, "resolved")
    })
})

describe("regras", () => {
    test("sem comunicação, até voltar ou ter a credencial revogada", async () => {
        const source = await device("battery_001")
        const { organization } = source
        await sleep(1_500)
        // Nunca comunicou: ainda não é uma falha.
        expect(await alertsOf(organization)).toEqual([])

        const last = battery(Date.now() - 10 * 60_000, 50)
        await publish(db, source, last)
        const alert = await alertWith(organization, "open")
        expect(alert).toMatchObject({
            rule: "communication_lost",
            details: { stale_after_seconds: 300 },
        })
        expect(Date.parse(alert.details.last_reading_at)).toBe(
            Date.parse(last.occurred_at),
        )
        await registry.revoke(source.username)
        await alertWith(organization, "resolved")
    })

    test("temperatura fora do limite é crítica, e um dado antigo não a resolve", async () => {
        const source = await device("battery_001")
        await ana.call("PATCH", source.path, {
            configuration: { max_temperature_c: 25 },
        })
        await publish(db, source, battery(Date.now(), 50))
        const alert = await alertWith(source.organization, "open")
        expect(alert).toMatchObject({
            rule: "temperature_out_of_range",
            severity: "critical",
            details: { temperature_c: 30, max_temperature_c: 25 },
        })
        await ana.call("PATCH", source.path, {
            stale_after_seconds: 1,
            configuration: { max_temperature_c: 35 },
        })
        await sleep(4_000)
        const active = await alertsOf(source.organization, "status=open")
        expect(active.map((item) => item.rule).toSorted()).toEqual([
            "communication_lost",
            "temperature_out_of_range",
        ])
    })

    test("leituras recusadas geram alerta", async () => {
        const source = await device("battery_001")
        await send(source, battery(Date.now(), 178.5))
        expect(await alertWith(source.organization, "open")).toMatchObject({
            rule: "invalid_readings",
            details: { reason: "contract_violation" },
        })
        await db.query(
            "UPDATE latest_rejections SET rejected_at = rejected_at - INTERVAL '1 hour' WHERE organization_id = $1",
            [source.organization],
        )
        await alertWith(source.organization, "resolved")
    })
})

test("a lista tem filtros e páginas, sem repetir nem pular", async () => {
    const { organization } = await device("battery_001")
    // Todos no mesmo instante, que é o caso difícil para a paginação.
    await db.query(
        `INSERT INTO alerts (organization_id, site_id, asset_id, rule, severity, details, opened_at, resolved_at)
        SELECT $1, 'site_001', 'battery_001', 'soc_out_of_range',
            CASE WHEN n = 1 THEN 'critical' ELSE 'warning' END, '{}', '2026-12-01T00:00:00Z', now()
        FROM generate_series(1, 7) AS n`,
        [organization],
    )
    const ids: string[] = []
    let after = ""
    do {
        const { status, body } = await ana.call(
            "GET",
            `/organizations/${organization}/alerts?limit=3${after && `&after=${after}`}`,
        )
        expect(status).toBe(200)
        ids.push(...body.items.map((item: { id: string }) => item.id))
        after = body.next ?? ""
    } while (after)
    expect(ids).toHaveLength(7)
    expect(new Set(ids).size).toBe(7)

    for (const [search, count] of [
        ["severity=critical", 1],
        ["status=resolved&acknowledged=false", 7],
        ["acknowledged=true", 0],
        ["status=open", 0],
        ["site_id=outra", 0],
        ["asset_id=battery_001", 7],
    ] as const)
        expect(await alertsOf(organization, search), search).toHaveLength(count)
})

test("cada papel do banco só alcança o que precisa", async () => {
    const attempts: [string, string, string[]][] = [
        [
            "aton_api",
            "POSTGRES_API_PASSWORD",
            [
                "SELECT * FROM outbox",
                "UPDATE alerts SET resolved_at = now()",
                "DELETE FROM alerts",
            ],
        ],
        [
            "aton_monitor",
            "POSTGRES_MONITOR_PASSWORD",
            [
                "SELECT password_hash FROM device_credentials",
                "SELECT * FROM users",
                "SELECT * FROM outbox",
                "UPDATE assets SET name = 'x'",
            ],
        ],
        [
            "aton_relay",
            "POSTGRES_RELAY_PASSWORD",
            [
                "SELECT * FROM alerts",
                "INSERT INTO outbox (topic, message_key, message) VALUES ('x', 'x', '{}')",
            ],
        ],
    ]
    for (const [user, password, statements] of attempts) {
        const client = new pg.Client({
            ...database,
            user,
            password: env(password),
        })
        await client.connect()
        try {
            for (const sql of statements)
                await expect(
                    client.query(sql),
                    `${user}: ${sql}`,
                ).rejects.toThrow(/permission denied/)
        } finally {
            await client.end()
        }
    }
})

test("com o Redpanda parado nada se perde: o evento sai quando ele volta", async () => {
    const { organization } = await device("battery_001")
    const id = randomUUID()
    await db.query(
        `INSERT INTO alerts (id, organization_id, site_id, asset_id, rule, severity, details, resolved_at)
        VALUES ($1, $2, 'site_001', 'battery_001', 'soc_out_of_range', 'warning', '{}', now())`,
        [id, organization],
    )
    await compose("stop", "redpanda")
    try {
        const { status } = await ana.call(
            "PUT",
            `/organizations/${organization}/alerts/${id}/acknowledgement`,
        )
        expect(status).toBe(200)
        await sleep(1_000)
        await compose("kill", "outbox-relay")
        const { rows } = await db.query(
            "SELECT 1 FROM outbox WHERE message -> 'payload' ->> 'alert_id' = $1",
            [id],
        )
        expect(rows.length).toBeGreaterThan(0)
    } finally {
        await compose("start", "redpanda")
        await compose("start", "outbox-relay")
    }
    // Pode repetir, com o mesmo event_id; não pode faltar.
    await expect
        .poll(
            async () => (await eventsOf(id)).map((event) => event.event_type),
            { timeout: 45_000, interval: 1_000 },
        )
        .toContain("alert.acknowledged")
    await expect
        .poll(async () => (await db.query("SELECT 1 FROM outbox")).rowCount, {
            timeout: 20_000,
        })
        .toBe(0)
})
