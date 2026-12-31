import pg from "pg"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { battery, device, publish, refreshHourly } from "./equipment.js"
import { signIn, type Person } from "./people.js"

const { read: env, database } = currentStack()

const LIMITS = {
    capacity_kwh: 10,
    min_soc_percent: 10,
    max_soc_percent: 95,
    max_charge_kw: 3,
    max_discharge_kw: 3,
}
const TARIFF = {
    name: "Branca",
    currency: "BRL",
    import_price_per_kwh: 0.75,
    export_price_per_kwh: 0.4,
    periods: [
        {
            name: "Ponta",
            days: [1, 2, 3, 4, 5, 6, 7],
            start_time: "18:00",
            end_time: "21:00",
            import_price_per_kwh: 1.2,
        },
    ],
}

let ana: Person
let bruno: Person
let carla: Person
let db: pg.Pool

beforeAll(async () => {
    ;[ana, bruno, carla] = (await Promise.all(
        ["ana", "bruno", "carla"].map(signIn),
    )) as [Person, Person, Person]
    db = new pg.Pool(database)
})
afterAll(() => db.end())

async function ok(response: Promise<{ status: number; body: any }>) {
    const { status, body } = await response
    expect(status, JSON.stringify(body)).toBeLessThan(300)
    return body
}

/** Uma leitura a cada meia hora nos últimos dias, com sol das 9h às 16h. */
async function insertHistory(organization: string, days: number) {
    for (const [table, asset, power] of [
        ["load_readings", "load_001", "1.5"],
        [
            "solar_readings",
            "solar_001",
            "CASE WHEN extract(hour FROM at AT TIME ZONE 'America/Sao_Paulo') BETWEEN 9 AND 15 THEN 4 ELSE 0 END",
        ],
    ] as const) {
        const solar = table === "solar_readings"
        await db.query(
            `INSERT INTO ${table} (organization_id, site_id, asset_id, occurred_at, event_id,
                ingested_at, correlation_id, power_kw, energy_total_kwh
                ${solar ? ", irradiance_w_m2, ambient_temperature_c, module_temperature_c" : ""})
            SELECT $1, 'site_001', $2, at, gen_random_uuid(), now(), 'it', ${power}, 0
                ${solar ? ", 0, 25, 25" : ""}
            FROM generate_series(date_trunc('hour', now()) - make_interval(days => $3), now(), '30 minutes') AS at`,
            [organization, asset, days],
        )
    }
    await refreshHourly(db, "load")
    await refreshHourly(db, "solar")
}

/** Instalação de Ana com tudo de que um plano precisa. */
async function plannable() {
    const source = await device("battery_001")
    const { organization, site } = source
    await insertHistory(organization, 5)
    for (const asset of [
        { id: "solar_001", type: "SOLAR_ARRAY" },
        { id: "load_001", type: "ENERGY_LOAD" },
        {
            id: "grid_001",
            type: "GRID_CONNECTION",
            configuration: { import_limit_kw: 10, export_limit_kw: 5 },
        },
    ])
        await ok(
            ana.call("POST", `${site}/assets`, { ...asset, name: asset.id }),
        )
    await ok(ana.call("PATCH", source.path, { configuration: LIMITS }))
    await publish(db, source, battery(Date.now(), 40))
    await ok(ana.call("PUT", `${site}/tariffs/2026-01-01`, TARIFF))
    return { ...source, plans: `${site}/energy-plans` }
}

const list = async (plans: string, search = "") =>
    (await ok(ana.call("GET", `${plans}?${search}`))).items as any[]

/** Espera o planejador propor um plano diferente do anterior. */
async function proposal(plans: string, previous?: string) {
    let found: any
    await expect
        .poll(
            async () => {
                ;[found] = await list(plans, "status=proposed")
                return found && found.id !== previous
            },
            { timeout: 30_000 },
        )
        .toBe(true)
    return found
}

/** Adianta a próxima análise, que seria em uma hora. */
const checkNow = (organization: string) =>
    db.query(
        "UPDATE planning_checks SET next_check_at = now() WHERE organization_id = $1",
        [organization],
    )

test("sem o cadastro completo, diz tudo o que falta", async () => {
    const { site } = await device("battery_001")
    const planning = () => ok(ana.call("GET", `${site}/planning`))
    await expect
        .poll(async () => (await planning()).checked_at, { timeout: 20_000 })
        .not.toBeNull()
    expect((await planning()).problems).toEqual([
        "no_tariff",
        "battery_limits",
        "no_grid",
        "no_solar",
        "no_load",
    ])
    expect(await list(`${site}/energy-plans`)).toEqual([])
    await ok(ana.call("PUT", `${site}/tariffs/2026-01-01`, TARIFF))
    await expect
        .poll(async () => (await planning()).problems, { timeout: 20_000 })
        .not.toContain("no_tariff")
})

describe("ciclo de um plano", () => {
    test("é proposto com custos, previsões e motivos", async () => {
        const { plans, site } = await plannable()
        const { id } = await proposal(plans)
        const plan = await ok(ana.call("GET", `${plans}/${id}`))
        expect(plan).toMatchObject({
            status: "proposed",
            currency: "BRL",
            decided_at: null,
            inputs: {
                battery: { asset_id: "battery_001", efficiency_assumed: true },
                grid: { import_limit_kw: 10, export_limit_kw: 5 },
            },
            forecasts: {
                // Todos os dias são iguais, então a previsão acerta.
                load: { energy_kwh: 36, history_days: 5, tested_days: 4 },
                solar: { energy_kwh: 28 },
            },
        })
        expect(plan.intervals).toHaveLength(96)
        expect(Date.parse(plan.ends_at) - Date.parse(plan.starts_at)).toBe(
            24 * 3_600_000,
        )
        for (const interval of plan.intervals) {
            expect(interval.soc_percent).toBeGreaterThanOrEqual(9.99)
            expect(interval.soc_percent).toBeLessThanOrEqual(95.01)
        }
        expect(plan.costs.plan.total).toBeLessThanOrEqual(
            plan.costs.baseline.total,
        )
        expect(
            (await ok(ana.call("GET", `${site}/planning`))).problems,
        ).toEqual([])
    })

    test("quem opera decide, e isso vai para a auditoria", async () => {
        const { plans, organization } = await plannable()
        const { id } = await proposal(plans)
        const approve = (person: Person, plan = id) =>
            person.call("PUT", `${plans}/${plan}/approval`)
        const cancel = (person: Person, plan = id) =>
            person.call("PUT", `${plans}/${plan}/cancellation`)

        expect((await bruno.call("GET", `${plans}/${id}`)).status).toBe(404)
        expect((await approve(bruno)).status).toBe(404)
        const members = `/organizations/${organization}/members`
        await ok(
            ana.call("PUT", `${members}/${bruno.id}`, { role: "operator" }),
        )
        await ok(ana.call("PUT", `${members}/${carla.id}`, { role: "viewer" }))
        expect((await carla.call("GET", `${plans}/${id}`)).status).toBe(200)
        expect((await approve(carla)).status).toBe(403)
        expect((await cancel(carla)).status).toBe(403)

        const approved = await ok(approve(bruno))
        expect(approved).toMatchObject({
            status: "approved",
            decided_by: bruno.id,
        })
        // Vale a primeira aprovação.
        expect(await ok(approve(ana))).toEqual(approved)
        const audit = await ok(
            ana.call(
                "GET",
                `/organizations/${organization}/audit-events?limit=1`,
            ),
        )
        expect(audit.items[0]).toMatchObject({
            action: "plan.updated",
            target: id,
            user_id: bruno.id,
            changes: { status: { before: "proposed", after: "approved" } },
        })

        // O aprovado continua valendo quando surge outra proposta.
        await checkNow(organization)
        const next = await proposal(plans, id)
        expect((await approve(ana, next.id)).body.error.code).toBe(
            "plan_in_force",
        )
        expect((await ok(cancel(ana))).status).toBe("cancelled")
        expect((await approve(ana)).body.error.code).toBe("plan_closed")
        expect((await ok(approve(ana, next.id))).status).toBe("approved")
        expect(
            (await list(plans, "decided=true")).map((plan) => plan.id),
        ).toEqual([next.id, id])
    })

    test("uma proposta nova expira a anterior, e o prazo expira qualquer uma", async () => {
        const { plans, organization } = await plannable()
        const first = await proposal(plans)
        await checkNow(organization)
        const second = await proposal(plans, first.id)
        const [expired] = await list(plans, "status=expired")
        expect(expired.id).toBe(first.id)
        expect(
            (await ana.call("PUT", `${plans}/${first.id}/approval`)).body.error,
        ).toMatchObject({ code: "plan_closed" })

        await ok(ana.call("PUT", `${plans}/${second.id}/approval`))
        await db.query(
            `UPDATE energy_plans SET starts_at = now() - INTERVAL '25 hours',
                ends_at = now() - INTERVAL '1 hour' WHERE id = $1`,
            [second.id],
        )
        expect(
            (await ok(ana.call("GET", `${plans}/${second.id}`))).status,
        ).toBe("expired")
        expect(
            (await ana.call("PUT", `${plans}/${second.id}/cancellation`))
                .status,
        ).toBe(409)
    })
})

test("cada papel do banco só alcança o que precisa", async () => {
    const attempts: [string, string, string[]][] = [
        [
            "aton_planner",
            "POSTGRES_PLANNER_PASSWORD",
            [
                "SELECT * FROM users",
                "SELECT * FROM device_credentials",
                "SELECT * FROM audit_events",
                "UPDATE assets SET name = 'x'",
                "UPDATE energy_plans SET decided_at = now()",
            ],
        ],
        [
            "aton_api",
            "POSTGRES_API_PASSWORD",
            [
                "INSERT INTO planning_checks (organization_id) VALUES ('x')",
                "DELETE FROM energy_plans",
                "UPDATE energy_plans SET costs = '{}'",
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
