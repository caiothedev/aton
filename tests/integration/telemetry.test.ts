import { randomUUID } from "node:crypto"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { battery, device, publish } from "./equipment.js"
import { signIn, type Person } from "./people.js"

const { read: env, database } = currentStack()
const HOUR = 3600 * 1000
const DAY = 24 * HOUR

let ana: Person
let bruno: Person
let db: pg.Pool

beforeAll(async () => {
    ;[ana, bruno] = await Promise.all([signIn("ana"), signIn("bruno")])
    db = new pg.Pool(database)
})
afterAll(() => db.end())

/** Grava leituras de consumo direto no banco: horário, potência e contador. */
async function insertLoad(
    organization: string,
    readings: [occurredAt: string, power: number, total: number][],
) {
    for (const [occurredAt, power, total] of readings)
        await db.query(
            `INSERT INTO load_readings (organization_id, site_id, asset_id, occurred_at, event_id,
                ingested_at, correlation_id, power_kw, energy_total_kwh)
            VALUES ($1, 'site_001', 'load_001', $2, $3, now(), 'it', $4, $5)`,
            [organization, occurredAt, randomUUID(), power, total],
        )
}

const refresh = (kind: string) =>
    db.query(
        `CALL refresh_continuous_aggregate('${kind}_hourly', now() - INTERVAL '30 days', now() - INTERVAL '1 hour')`,
    )

const search = (values: Record<string, string>) => new URLSearchParams(values)

describe("estado atual", () => {
    test("uma leitura atrasada não substitui a mais nova", async () => {
        const source = await device("battery_001")
        const state = async () =>
            (await ana.call("GET", `${source.path}/state`)).body
        expect(await state()).toMatchObject({
            status: "unavailable",
            occurred_at: null,
            measurements: null,
        })

        const now = Date.now()
        const newest = battery(now, 80)
        await publish(db, source, newest)
        await publish(db, source, battery(now - HOUR, 20))
        expect(await state()).toMatchObject({
            asset_id: "battery_001",
            type: "BATTERY_SYSTEM",
            status: "current",
            occurred_at: newest.occurred_at,
            measurements: newest.payload,
        })

        await ana.call("PATCH", source.path, { stale_after_seconds: 1 })
        await expect
            .poll(async () => (await state()).status, { timeout: 5_000 })
            .toBe("stale")
        const list = await ana.call("GET", `${source.site}/state`)
        expect(list.body).toEqual({ items: [await state()], next: null })
    })
})

describe("histórico", () => {
    test("a paginação não repete nem pula leituras do mesmo instante", async () => {
        const source = await device("load_001")
        const start = Math.floor((Date.now() - 2 * DAY) / HOUR) * HOUR
        // Três leituras por instante, com microssegundos.
        const at = (n: number) =>
            new Date(start + Math.floor(n / 3))
                .toISOString()
                .replace("Z", "123Z")
        await insertLoad(
            source.organization,
            Array.from({ length: 21 }, (_, n) => [at(n), n, n]),
        )
        const read = async (from: string, to: string) => {
            const powers: number[] = []
            let after = ""
            do {
                const { status, body } = await ana.call(
                    "GET",
                    `${source.path}/readings?${search({ from, to, limit: "4", ...(after && { after }) })}`,
                )
                expect(status).toBe(200)
                powers.push(
                    ...body.items.map(
                        (item: any) => item.measurements.power_kw,
                    ),
                )
                after = body.next ?? ""
            } while (after)
            return powers
        }
        const end = new Date(start + HOUR).toISOString()
        const all = await read(at(0), end)
        expect(all).toHaveLength(21)
        expect(all.toSorted((a, b) => a - b)).toEqual(
            Array.from({ length: 21 }, (_, n) => n),
        )
        // Inclui o início e exclui o fim.
        expect(await read(at(3), at(9))).toHaveLength(6)
    })

    test("agregados por hora e por dia, no fuso da instalação", async () => {
        const source = await device("load_001")
        // Meia-noite em São Paulo, três dias atrás.
        const midnight = Math.floor(Date.now() / DAY) * DAY - 3 * DAY + 3 * HOUR
        const at = (hours: number) =>
            new Date(midnight + hours * HOUR).toISOString()
        await insertLoad(source.organization, [
            [at(-0.5), 1, 100],
            [at(0.1), 2, 101],
            [at(0.5), 4, 102],
            // Sem comunicação por 4 horas: a energia aparece na volta.
            [at(5), 6, 110],
            // Medidor trocado no dia seguinte.
            [at(25), 1, 3],
            [at(26), 1, 5],
        ])
        await refresh("load")
        const read = async (interval: string, from: number, to: number) =>
            (
                await ana.call(
                    "GET",
                    `${source.path}/aggregates?${search({ interval, from: at(from), to: at(to) })}`,
                )
            ).body

        const hours = await read("hour", 0, 30)
        expect(hours.timezone).toBe("America/Sao_Paulo")
        expect(
            hours.items.map((item: any) => [
                item.start,
                item.samples,
                item.measurements.power_avg_kw,
                item.measurements.energy_kwh,
            ]),
        ).toEqual([
            [at(0), 2, 3, 2],
            [at(5), 1, 6, 8],
            [at(25), 1, 1, null],
            [at(26), 1, 1, 2],
        ])

        // "from" no meio do dia devolve o dia inteiro.
        const days = await read("day", 12, 30)
        expect(
            days.items.map((item: any) => [
                item.start,
                item.samples,
                item.measurements,
            ]),
        ).toEqual([
            [
                at(0),
                3,
                {
                    power_avg_kw: 4,
                    power_min_kw: 2,
                    power_max_kw: 6,
                    energy_kwh: 10,
                },
            ],
            [
                at(24),
                2,
                {
                    power_avg_kw: 1,
                    power_min_kw: 1,
                    power_max_kw: 1,
                    energy_kwh: null,
                },
            ],
        ])
    })

    test("leituras atrasadas entram em períodos já comprimidos, uma só vez", async () => {
        const source = await device("battery_001")
        const hour = Math.floor((Date.now() - 10 * DAY) / HOUR) * HOUR
        const first = battery(hour, 40)
        await publish(db, source, first)
        await db.query(
            `SELECT compress_chunk(chunk, if_not_compressed => true)
            FROM show_chunks('battery_readings', older_than => INTERVAL '8 days') AS chunk`,
        )
        await refresh("battery")

        const late = battery(hour + 1000, 60)
        await publish(db, source, first, late, late, battery(hour + 2000, 80))
        await refresh("battery")
        const { body } = await ana.call(
            "GET",
            `${source.path}/aggregates?${search({
                interval: "hour",
                from: new Date(hour).toISOString(),
                to: new Date(hour + HOUR).toISOString(),
            })}`,
        )
        expect(body.items).toMatchObject([
            {
                samples: 3,
                measurements: {
                    soc_avg_percent: 60,
                    soc_min_percent: 40,
                    soc_max_percent: 80,
                },
            },
        ])
    })

    test("todos os tipos de equipamento respondem", async () => {
        const range = {
            from: new Date(Date.now() - DAY).toISOString(),
            to: new Date().toISOString(),
        }
        for (const asset of ["battery_1", "grid_1", "load_1", "solar_1"]) {
            const { path } = await device(asset)
            for (const query of [
                `readings?${search(range)}`,
                `aggregates?${search({ ...range, interval: "hour" })}`,
                `aggregates?${search({ ...range, interval: "day" })}`,
            ])
                expect(
                    await ana.call("GET", `${path}/${query}`),
                    `${asset} ${query}`,
                ).toMatchObject({ status: 200, body: { items: [] } })
        }
    })

    test("períodos e cursores inválidos são recusados", async () => {
        const { path } = await device("load_001")
        const from = "2026-01-01T00:00:00Z"
        for (const query of [
            "readings",
            `readings?${search({ from, to: "2026-01-09T00:00:00Z" })}`,
            `readings?${search({ from, to: from })}`,
            `readings?${search({ from, to: "2026-01-02T00:00:00Z", after: "x" })}`,
            `aggregates?${search({ from, to: "2026-02-02T00:00:00Z", interval: "hour" })}`,
            `aggregates?${search({ from, to: "2026-01-02T00:00:00Z", interval: "minute" })}`,
        ])
            expect(
                (await ana.call("GET", `${path}/${query}`)).status,
                query,
            ).toBe(400)
    })
})

test("a hora em que o período termina entra inteira nos agregados", async () => {
    const source = await device("load_001")
    const start = Math.floor(Date.now() / HOUR) * HOUR - 5 * HOUR
    const at = (hours: number) => new Date(start + hours * HOUR).toISOString()
    await insertLoad(source.organization, [
        [at(0.25), 2, 100],
        [at(0.75), 4, 101],
        [at(1.25), 9, 102],
    ])
    const samples = async (to: string) => {
        const { body } = await ana.call(
            "GET",
            `${source.path}/aggregates?${search({ from: at(0), to, interval: "hour" })}`,
        )
        return body.items.map((item: any) => item.samples)
    }
    expect(await samples(at(0.5))).toEqual([2])
    expect(await samples(at(1))).toEqual([2])
    expect(await samples(at(1.5))).toEqual([2, 1])
})

test("valores que o banco não representa são recusados, sem erro interno", async () => {
    const { organization, site, path } = await device("load_001")
    const org = `/organizations/${organization}`
    const id = "urn:uuid:11111111-1111-4111-8111-111111111111"
    const tariff = {
        name: "Branca",
        currency: "BRL",
        import_price_per_kwh: 1,
        export_price_per_kwh: 0,
        periods: [] as object[],
    }
    const period = {
        name: "a\u0000b",
        days: [1],
        start_time: "01:00",
        end_time: "02:00",
        import_price_per_kwh: 1,
    }
    const yearZero = search({
        from: "0000-01-01T00:00:00Z",
        to: "0000-01-02T00:00:00Z",
    })
    const offset = search({
        from: "2026-01-01T00:00:00+23:59",
        to: "2026-01-02T00:00:00+23:59",
    })
    const requests: [string, string, object?][] = [
        ["PATCH", org, { name: "a\u0000b" }],
        ["PATCH", site, { timezone: "a\u0000b" }],
        ["PUT", `${site}/tariffs/2026-01-01`, { ...tariff, periods: [period] }],
        ["PUT", `${site}/tariffs/0000-01-01`, tariff],
        ["PUT", `${org}/members/${id}`, { role: "viewer" }],
        ["GET", `${org}/alerts/${id}`],
        ["GET", `${path}/readings?${yearZero}`],
        ["GET", `${path}/aggregates?${yearZero}&interval=day`],
        ["GET", `${path}/readings?${offset}`],
    ]
    for (const [method, url, body] of requests)
        expect(
            await ana.call(method, url, body),
            `${method} ${url}`,
        ).toMatchObject({
            status: 400,
            body: { error: { code: "invalid_value" } },
        })
})

describe("isolamento da telemetria", () => {
    test("quem é de fora recebe 404, e quem só lê consulta", async () => {
        const { organization, path, site } = await device("load_001")
        const range = {
            from: new Date(Date.now() - DAY).toISOString(),
            to: new Date().toISOString(),
        }
        const paths = [
            `${site}/state`,
            `${path}/state`,
            `${path}/readings?${search(range)}`,
            `${path}/aggregates?${search({ ...range, interval: "hour" })}`,
        ]
        const expectAll = async (status: number) => {
            for (const url of paths)
                expect((await bruno.call("GET", url)).status, url).toBe(status)
        }
        await expectAll(404)
        await ana.call(
            "PUT",
            `/organizations/${organization}/members/${bruno.id}`,
            { role: "viewer" },
        )
        await expectAll(200)
    })

    test("consultas sem filtro só alcançam as organizações do usuário", async () => {
        const source = await device("battery_001")
        await publish(db, source, battery(Date.now(), 50))
        await insertLoad(source.organization, [
            [new Date().toISOString(), 1, 1],
        ])
        const client = new pg.Client({
            ...database,
            user: "aton_api",
            password: env("POSTGRES_API_PASSWORD"),
        })
        await client.connect()
        try {
            const visible = async (user: string, table: string) => {
                await client.query(
                    "SELECT set_config('app.user_id', $1, false)",
                    [user],
                )
                const { rows } = await client.query(
                    `SELECT DISTINCT organization_id FROM ${table}`,
                )
                return rows.map((row) => row.organization_id)
            }
            for (const table of [
                "latest_readings",
                "member_battery_readings",
                "member_battery_hourly",
                "member_load_readings",
                "member_load_hourly",
            ]) {
                expect(await visible(ana.id, table), table).toContain(
                    source.organization,
                )
                expect(await visible(bruno.id, table), table).not.toContain(
                    source.organization,
                )
                expect(await visible("", table), table).toEqual([])
            }
            for (const table of ["battery_readings", "battery_hourly"])
                await expect(
                    client.query(`SELECT * FROM ${table}`),
                    table,
                ).rejects.toThrow(/permission denied/)
        } finally {
            await client.end()
        }
    })
})
