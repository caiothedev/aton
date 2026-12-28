import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { newId, organizationOf, signIn, type Person } from "./people.js"

const { read: env, target, database } = currentStack()

let ana: Person
let bruno: Person

beforeAll(async () => {
    ;[ana, bruno] = await Promise.all([signIn("ana"), signIn("bruno")])
})

describe("organizações", () => {
    test("quem não é membro não vê nem altera nada, e recebe 404", async () => {
        const id = await organizationOf(ana)
        const attempts: [string, string, object?][] = [
            ["GET", `/organizations/${id}`],
            ["PATCH", `/organizations/${id}`, { name: "Invadida" }],
            ["GET", `/organizations/${id}/members`],
            [
                "PUT",
                `/organizations/${id}/members/${bruno.id}`,
                { role: "owner" },
            ],
            ["DELETE", `/organizations/${id}/members/${ana.id}`],
        ]
        for (const [method, path, body] of attempts)
            expect(
                (await bruno.call(method, path, body)).status,
                `${method} ${path}`,
            ).toBe(404)
        const { body } = await bruno.call("GET", "/organizations?limit=100")
        expect(body.items.map((o: { id: string }) => o.id)).not.toContain(id)
        expect((await ana.call("GET", `/organizations/${id}`)).body.name).toBe(
            "Fazenda Solar",
        )
    })

    test("um identificador em uso não pode ser tomado", async () => {
        const id = await organizationOf(ana)
        const taken = await bruno.call("POST", "/organizations", {
            id,
            name: "Outra",
        })
        expect(taken).toMatchObject({
            status: 409,
            body: { error: { code: "organization_exists" } },
        })
    })

    test("cada papel faz só o que pode", async () => {
        const id = await organizationOf(ana)
        const member = (person: Person) =>
            `/organizations/${id}/members/${person.id}`
        const as = (role: string) => ana.call("PUT", member(bruno), { role })

        for (const role of ["viewer", "operator"]) {
            expect((await as(role)).body.role).toBe(role)
            const seen = await bruno.call("GET", `/organizations/${id}/members`)
            expect(seen.body.items).toHaveLength(2)
            const rename = await bruno.call("PATCH", `/organizations/${id}`, {
                name: "Outra",
            })
            expect(rename.status).toBe(403)
            const promote = await bruno.call("PUT", member(bruno), {
                role: "admin",
            })
            expect(promote.status).toBe(403)
            expect((await bruno.call("DELETE", member(ana))).status).toBe(403)
        }

        await as("admin")
        const rename = await bruno.call("PATCH", `/organizations/${id}`, {
            name: "Renomeada",
        })
        expect(rename.body).toMatchObject({ name: "Renomeada", role: "admin" })
        // Um administrador não cria, rebaixa nem remove um proprietário.
        for (const attempt of [
            bruno.call("PUT", member(bruno), { role: "owner" }),
            bruno.call("PUT", member(ana), { role: "viewer" }),
            bruno.call("DELETE", member(ana)),
        ])
            expect((await attempt).status).toBe(403)

        // Qualquer membro pode sair, e perde o acesso na hora.
        expect((await bruno.call("DELETE", member(bruno))).status).toBe(204)
        expect((await bruno.call("GET", `/organizations/${id}`)).status).toBe(
            404,
        )
    })

    test("a organização nunca fica sem proprietário, nem em saídas simultâneas", async () => {
        const id = await organizationOf(ana)
        const path = `/organizations/${id}/members/`
        const alone = await ana.call("DELETE", path + ana.id)
        expect(alone).toMatchObject({
            status: 409,
            body: { error: { code: "last_owner" } },
        })
        // Várias rodadas: um deadlock aqui não aparece sempre.
        for (let round = 0; round < 8; round++) {
            const shared = `/organizations/${await organizationOf(ana)}/members/`
            await ana.call("PUT", shared + bruno.id, { role: "owner" })
            const exits = await Promise.all([
                ana.call("DELETE", shared + ana.id),
                bruno.call("DELETE", shared + bruno.id),
            ])
            expect(exits.map(({ status }) => status).toSorted()).toEqual([
                204, 409,
            ])
        }
    })

    test("um usuário desconhecido não vira membro", async () => {
        const id = await organizationOf(ana)
        const unknown = `/organizations/${id}/members/${randomUUID()}`
        for (const [method, body] of [
            ["PUT", { role: "viewer" }],
            ["DELETE", undefined],
        ] as const)
            expect((await ana.call(method, unknown, body)).status).toBe(404)
    })

    test("a lista é paginada sem repetir nem pular", async () => {
        const created = [
            await organizationOf(bruno),
            await organizationOf(bruno),
            await organizationOf(bruno),
        ]
        const seen: string[] = []
        let after = ""
        do {
            const { body } = await bruno.call(
                "GET",
                `/organizations?limit=2${after && `&after=${after}`}`,
            )
            seen.push(...body.items.map((o: { id: string }) => o.id))
            after = body.next ?? ""
        } while (after)
        expect(new Set(seen).size).toBe(seen.length)
        expect(seen).toEqual(expect.arrayContaining(created))
    })
})

describe("instalações e equipamentos", () => {
    const newSite = {
        id: "site_001",
        name: "Galpão",
        timezone: "America/Sao_Paulo",
    }
    const newBattery = {
        id: "battery_001",
        type: "BATTERY_SYSTEM",
        name: "Banco de baterias",
        configuration: { capacity_kwh: 10, min_soc_percent: 10 },
    }

    /** Organização de Ana com uma instalação e uma bateria. */
    async function installation() {
        const organization = `/organizations/${await organizationOf(ana)}`
        const site = `${organization}/sites/${newSite.id}`
        const asset = `${site}/assets/${newBattery.id}`
        expect(
            (await ana.call("POST", `${organization}/sites`, newSite)).status,
        ).toBe(201)
        expect(
            (await ana.call("POST", `${site}/assets`, newBattery)).status,
        ).toBe(201)
        return { organization, site, asset }
    }

    const tariff = {
        name: "Branca",
        currency: "BRL",
        import_price_per_kwh: 0.82,
        export_price_per_kwh: 0.5,
        periods: [
            {
                name: "Ponta",
                days: [1, 2, 3, 4, 5],
                start_time: "18:00",
                end_time: "21:00",
                import_price_per_kwh: 1.93,
            },
        ],
    }

    test("cadastro, consulta e alteração", async () => {
        const { site, asset } = await installation()
        const created = await ana.call("GET", asset)
        expect(created.body).toMatchObject({
            ...newBattery,
            stale_after_seconds: 300,
            credential: { status: "none", changed_at: null },
        })
        const changed = await ana.call("PATCH", asset, {
            stale_after_seconds: 60,
            configuration: { capacity_kwh: 12 },
        })
        expect(changed.body).toMatchObject({
            name: newBattery.name,
            stale_after_seconds: 60,
            configuration: { capacity_kwh: 12 },
        })
        expect(changed.body.configuration).not.toHaveProperty("min_soc_percent")
        expect(
            (await ana.call("PATCH", site, { timezone: "America/Manaus" }))
                .body,
        ).toMatchObject({ name: "Galpão", timezone: "America/Manaus" })
        const list = await ana.call("GET", `${site}/assets`)
        expect(list.body.items).toEqual([changed.body])
    })

    test("repetidos, inexistentes e inválidos têm erros próprios", async () => {
        const { organization, site, asset } = await installation()
        const cases: [string, string, object | undefined, number, string][] = [
            ["POST", `${organization}/sites`, newSite, 409, "site_exists"],
            ["POST", `${site}/assets`, newBattery, 409, "asset_exists"],
            [
                "PATCH",
                site,
                { timezone: "Marte/Base_1" },
                400,
                "invalid_timezone",
            ],
            [
                "PATCH",
                asset,
                { configuration: { import_limit_kw: 1 } },
                400,
                "invalid_configuration",
            ],
            ["PATCH", asset, { type: "SMART_METER" }, 400, "invalid_request"],
            [
                "POST",
                `${organization}/sites/outra/assets`,
                newBattery,
                404,
                "not_found",
            ],
            ["DELETE", `${asset}/credential`, undefined, 404, "not_found"],
        ]
        for (const [method, path, body, status, code] of cases)
            expect(
                await ana.call(method, path, body),
                `${method} ${path}`,
            ).toMatchObject({ status, body: { error: { code } } })
    })

    test("quem só lê não altera, e quem é de fora não vê", async () => {
        const { organization, site, asset } = await installation()
        const reads = [
            `${organization}/sites`,
            site,
            `${site}/assets`,
            asset,
            `${site}/tariffs`,
        ]
        const writes: [string, string, object?][] = [
            ["POST", `${organization}/sites`, { ...newSite, id: "outra" }],
            ["PATCH", site, { name: "x" }],
            ["POST", `${site}/assets`, { ...newBattery, id: "battery_002" }],
            ["PATCH", asset, { name: "x" }],
            ["PUT", `${asset}/credential`],
            ["DELETE", `${asset}/credential`],
            ["PUT", `${site}/tariffs/2026-01-01`, tariff],
            ["DELETE", `${site}/tariffs/2026-01-01`],
            ["GET", `${organization}/audit-events`],
        ]
        const expectAll = async (read: number, write: number) => {
            for (const path of reads)
                expect((await bruno.call("GET", path)).status, path).toBe(read)
            for (const [method, path, body] of writes)
                expect(
                    (await bruno.call(method, path, body)).status,
                    `${method} ${path}`,
                ).toBe(write)
        }
        await expectAll(404, 404)
        for (const role of ["viewer", "operator"]) {
            await ana.call("PUT", `${organization}/members/${bruno.id}`, {
                role,
            })
            await expectAll(200, 403)
        }
    })

    test("tarifas são gravadas por data de início", async () => {
        const { site } = await installation()
        const tariffs = `${site}/tariffs`
        await ana.call("PUT", `${tariffs}/2026-07-01`, tariff)
        await ana.call("PUT", `${tariffs}/2026-01-01`, tariff)
        const updated = await ana.call("PUT", `${tariffs}/2026-01-01`, {
            ...tariff,
            import_price_per_kwh: 0.75,
        })
        expect(updated.body).toMatchObject({
            ...tariff,
            valid_from: "2026-01-01",
            import_price_per_kwh: 0.75,
        })
        const { body } = await ana.call("GET", tariffs)
        expect(
            body.items.map((t: { valid_from: string }) => t.valid_from),
        ).toEqual(["2026-01-01", "2026-07-01"])
        const remove = () => ana.call("DELETE", `${tariffs}/2026-01-01`)
        expect((await remove()).status).toBe(204)
        expect((await remove()).status).toBe(404)
    })

    test("a auditoria diz quem mudou o quê, sem guardar segredos", async () => {
        const { organization, asset } = await installation()
        await ana.call("PATCH", asset, { stale_after_seconds: 60 })
        // Gravar o mesmo valor não é uma mudança.
        await ana.call("PATCH", asset, { stale_after_seconds: 60 })
        const issued = await ana.call("PUT", `${asset}/credential`)
        expect(issued.body.password).toMatch(/^[\w-]{32}$/)
        await ana.call("DELETE", `${asset}/credential`)

        const events: any[] = []
        let after = ""
        do {
            const { body } = await ana.call(
                "GET",
                `${organization}/audit-events?limit=3${after && `&after=${after}`}`,
            )
            events.push(...body.items)
            after = body.next ?? ""
        } while (after)
        expect(events.map((event) => event.action)).toEqual([
            "credential.updated",
            "credential.created",
            "asset.updated",
            "asset.created",
            "site.created",
            "member.created",
            "organization.created",
        ])
        expect(events[2]).toMatchObject({
            user_id: ana.id,
            target: "site_001/battery_001",
            changes: { stale_after_seconds: { before: 300, after: 60 } },
        })
        expect(events[2].request_id).toBeTruthy()
        expect(JSON.stringify(events)).not.toMatch(/password|salt|hash/)
    })
})

test("com o banco congelado a API responde 503 e depois se recupera", async () => {
    const compose = (command: string) =>
        execFileSync(
            "docker",
            ["compose", ...target.compose, command, "timescaledb"],
            { cwd: target.cwd, env: target.env, stdio: "ignore" },
        )
    compose("pause")
    try {
        const started = performance.now()
        const { status, body } = await ana.call("GET", "/me")
        expect(status).toBe(503)
        expect(body.error.code).toBe("unavailable")
        expect(performance.now() - started).toBeLessThan(8000)
    } finally {
        compose("unpause")
    }
    expect((await ana.call("GET", "/me")).status).toBe(200)
})

// As rotas filtram, mas quem garante é o banco: aqui não há API no caminho.
describe("papel da API no banco", () => {
    let pool: pg.Pool
    beforeAll(() => {
        pool = new pg.Pool({
            ...database,
            user: "aton_api",
            password: env("POSTGRES_API_PASSWORD"),
            max: 1,
        })
    })
    afterAll(() => pool.end())

    async function asUser(id: string, sql: string) {
        const client = await pool.connect()
        try {
            await client.query("BEGIN")
            await client.query("SELECT set_config('app.user_id', $1, true)", [
                id,
            ])
            return await client.query(sql)
        } finally {
            await client.query("ROLLBACK")
            client.release()
        }
    }

    test("sem usuário, nenhuma linha aparece", async () => {
        await organizationOf(ana)
        for (const table of ["organizations", "memberships", "users"])
            expect(
                (await asUser("", `SELECT * FROM ${table}`)).rowCount,
                table,
            ).toBe(0)
    })

    test("consultas sem filtro só alcançam as organizações do usuário", async () => {
        const id = await organizationOf(ana)
        const visible = async (person: Person) =>
            (await asUser(person.id, "SELECT id FROM organizations")).rows.map(
                (row) => row.id,
            )
        expect(await visible(ana)).toContain(id)
        expect(await visible(bruno)).not.toContain(id)
        const update = await asUser(
            bruno.id,
            `UPDATE organizations SET name = 'x' WHERE id = '${id}'`,
        )
        expect(update.rowCount).toBe(0)
        await expect(
            asUser(
                bruno.id,
                `INSERT INTO memberships VALUES ('${id}', '${bruno.id}', 'viewer')`,
            ),
        ).rejects.toThrow(/row-level security/)
    })

    test("o papel não alcança a telemetria nem cria usuários", async () => {
        for (const sql of [
            "SELECT * FROM battery_readings",
            "SELECT password_hash FROM device_credentials",
            "UPDATE audit_events SET action = 'x'",
            "DELETE FROM audit_events",
            "INSERT INTO users (issuer, subject) VALUES ('x', 'x')",
            "SELECT password FROM auth.accounts",
            "SELECT private_key FROM auth.jwks",
            "INSERT INTO organizations (id, name) VALUES ('x', 'x')",
        ])
            await expect(asUser(ana.id, sql), sql).rejects.toThrow(
                /permission denied/,
            )
    })
})
