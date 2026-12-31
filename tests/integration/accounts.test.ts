import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { promisify } from "node:util"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { newId, organizationOf, signIn, type Person } from "./people.js"

const { read: env, emailedTokens, target, database } = currentStack()
const api = `http://127.0.0.1:${env("API_PORT")}`
const PASSWORD = "uma senha bem longa"

const compose = async (...args: string[]) =>
    (
        await promisify(execFile)(
            "docker",
            ["compose", ...target.compose, ...args],
            {
                cwd: target.cwd,
                env: target.env,
                maxBuffer: 64 * 1024 * 1024,
            },
        )
    ).stdout

let db: pg.Client
let ana: Person
let bruno: Person
beforeAll(async () => {
    db = new pg.Client(database)
    await db.connect()
    ;[ana, bruno] = await Promise.all([signIn("ana"), signIn("bruno")])
})
afterAll(() => db?.end())

const newEmail = () => `pessoa.${randomUUID().slice(0, 8)}@example.com`

/** Cada teste chega de um endereço próprio, para não gastar o limite dos outros. */
let addresses = 0
const newAddress = () => `10.9.${addresses >> 8}.${addresses++ & 255}`

async function post(
    path: string,
    options: { body?: object; bearer?: string; from?: string } = {},
) {
    const { body, bearer, from = newAddress() } = options
    const response = await fetch(`${api}/api/${path}`, {
        method: "POST",
        headers: {
            "x-aton-proxy-secret": env("API_PROXY_SECRET"),
            "x-aton-client-ip": from,
            ...(body && { "content-type": "application/json" }),
            ...(bearer && { authorization: `Bearer ${bearer}` }),
        },
        ...(body && { body: JSON.stringify(body) }),
    })
    const text = await response.text()
    return { status: response.status, body: text ? JSON.parse(text) : null }
}

/** Token do link do enésimo e-mail, esperando ele ser enviado. */
async function linkTo(address: string, path: string, nth = 1) {
    let tokens: string[] = []
    await expect
        .poll(
            async () => {
                tokens = await emailedTokens(address, path)
                return tokens.length
            },
            { timeout: 10_000 },
        )
        .toBeGreaterThanOrEqual(nth)
    return tokens[nth - 1]!
}

const accessToken = async (session: string) =>
    (await post("auth/token", { bearer: session })).body.access_token as string

async function newAccount(email = newEmail()) {
    const created = await post("auth/sign-up", {
        body: { name: "Pessoa Nova", email, password: PASSWORD },
    })
    expect(created.status).toBe(201)
    return { email, session: created.body.session_token as string }
}

const verify = async (email: string) =>
    post("auth/verify-email", {
        body: { token: await linkTo(email, "/auth/verify") },
    })

describe("confirmação de e-mail", () => {
    test("libera criar uma organização, e o link não serve para outra coisa", async () => {
        const { email, session } = await newAccount()
        const create = async () =>
            post("v1/organizations", {
                bearer: await accessToken(session),
                body: { id: newId(), name: "Fazenda" },
            })
        const refused = await create()
        expect(refused.status).toBe(403)
        expect(refused.body.error.code).toBe("email_unverified")

        const token = await linkTo(email, "/auth/verify")
        const misuse = await post("auth/new-password", {
            body: { token, password: "outra senha bem longa" },
        })
        expect(misuse.body.error.code).toBe("invalid_link")
        expect((await verify(email)).status).toBe(204)
        expect((await create()).status).toBe(201)
        const again = await post("auth/verification", { bearer: session })
        expect(again.body.error.code).toBe("email_verified")
    })

    test("um token inventado é recusado", async () => {
        const response = await post("auth/verify-email", {
            body: { token: "abc.def.ghi" },
        })
        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe("invalid_link")
    })
})

describe("senha esquecida", () => {
    test("o link troca a senha uma vez e encerra as sessões", async () => {
        const { email, session } = await newAccount()
        expect(
            (await post("auth/password-reset", { body: { email } })).status,
        ).toBe(202)
        const token = await linkTo(email, "/auth/reset")
        const { rows } = await db.query(
            "SELECT identifier FROM auth.verifications",
        )
        expect(JSON.stringify(rows)).not.toContain(token)

        const change = (password: string) =>
            post("auth/new-password", { body: { token, password } })
        expect((await change("curta")).status).toBe(400)
        expect((await change("outra senha bem longa")).status).toBe(204)
        expect((await change("mais uma senha longa")).body.error.code).toBe(
            "invalid_link",
        )

        expect((await post("auth/token", { bearer: session })).status).toBe(401)
        const enter = (password: string) =>
            post("auth/sign-in", { body: { email, password } })
        expect((await enter(PASSWORD)).status).toBe(401)
        const entered = await enter("outra senha bem longa")
        expect(entered.status).toBe(200)
        // Quem recebeu o link recebe e-mails neste endereço.
        const me = await fetch(`${api}/api/v1/me`, {
            headers: {
                authorization: `Bearer ${await accessToken(entered.body.session_token)}`,
            },
        })
        expect(await me.json()).toMatchObject({ email_verified: true })
    })

    test("um e-mail sem conta recebe a mesma resposta, e nenhum e-mail", async () => {
        const email = newEmail()
        const response = await post("auth/password-reset", { body: { email } })
        expect(response).toEqual({ status: 202, body: null })
        // O envio de um pedido seguinte já aconteceu; o deste teria aparecido antes.
        const other = await newAccount()
        await post("auth/password-reset", { body: { email: other.email } })
        await linkTo(other.email, "/auth/reset")
        expect(await emailedTokens(email, "/auth/reset")).toEqual([])
    })
})

describe("sessões e limites", () => {
    test("uma sessão parada há uma hora acaba", async () => {
        const { email, session } = await newAccount()
        const age = (minutes: number) =>
            db.query(
                `UPDATE auth.sessions SET updated_at = now() - make_interval(mins => $2)
                WHERE user_id = (SELECT id FROM auth.users WHERE email = $1)`,
                [email, minutes],
            )
        await age(59)
        expect((await post("auth/token", { bearer: session })).status).toBe(200)
        await age(61)
        expect((await post("auth/token", { bearer: session })).status).toBe(401)
    })

    test("as contagens sobrevivem a um reinício da API e não guardam o e-mail", async () => {
        const { email } = await newAccount()
        const from = newAddress()
        const enter = (password: string, address = from) =>
            post("auth/sign-in", { body: { email, password }, from: address })
        for (let n = 0; n < 10; n++)
            expect((await enter("errada")).status).toBe(401)
        await compose("restart", "api")
        await expect
            .poll(
                () =>
                    enter(PASSWORD).then(
                        ({ status }) => status,
                        () => "fora do ar",
                    ),
                { timeout: 30_000 },
            )
            .toBe(429)
        // De outro lugar, a conta continua acessível.
        expect((await enter(PASSWORD, newAddress())).status).toBe(200)
        const { rows } = await db.query("SELECT * FROM auth.rate_limits")
        expect(rows.length).toBeGreaterThan(0)
        expect(JSON.stringify(rows)).not.toMatch(/@|10\.9\./)
    })
})

describe("convites", () => {
    const invite = (person: Person, organization: string, body: object) =>
        person.call("POST", `/organizations/${organization}/invitations`, body)

    test("quem recebe cria a conta com o mesmo e-mail e aceita", async () => {
        const organization = await organizationOf(ana)
        const email = newEmail()
        const sent = await invite(ana, organization, {
            email: email.toUpperCase(),
            role: "operator",
        })
        expect(sent).toMatchObject({
            status: 201,
            body: { email, role: "operator", expired: false },
        })
        const token = await linkTo(email, "/invitations")

        const wrong = await bruno.call("POST", "/invitations/accept", { token })
        expect(wrong.body.error.code).toBe("invitation_for_another_email")

        const { session } = await newAccount(email)
        const call = async (path: string) =>
            post(`v1/invitations/${path}`, {
                bearer: await accessToken(session),
                body: { token },
            })
        expect((await call("preview")).body).toMatchObject({
            organization_id: organization,
            organization_name: "Fazenda Solar",
            role: "operator",
        })
        expect(await call("accept")).toEqual({
            status: 200,
            body: { organization_id: organization },
        })
        expect((await call("accept")).status).toBe(404)
        // Só quem recebeu o e-mail tem o token: aceitar também confirma o endereço.
        const resend = await post("auth/verification", { bearer: session })
        expect(resend.body.error.code).toBe("email_verified")

        const members = await ana.call(
            "GET",
            `/organizations/${organization}/members`,
        )
        expect(members.body.items).toContainEqual(
            expect.objectContaining({ email, role: "operator" }),
        )
        const audit = await ana.call(
            "GET",
            `/organizations/${organization}/audit-events`,
        )
        const actions = audit.body.items.map(
            (e: { action: string }) => e.action,
        )
        expect(actions).toContain("invitation.created")
        expect(JSON.stringify(audit.body)).not.toContain("token_hash")
    })

    test("reenviar ou cancelar invalida o link anterior", async () => {
        const organization = await organizationOf(ana)
        const body = { email: "bruno@example.com", role: "viewer" }
        const path = `/organizations/${organization}/invitations`
        const before = (await emailedTokens(body.email, "/invitations")).length
        await invite(ana, organization, body)
        const first = await linkTo(body.email, "/invitations", before + 1)
        const { body: second } = await invite(ana, organization, body)
        const latest = await linkTo(body.email, "/invitations", before + 2)
        const preview = (token: string) =>
            bruno.call("POST", "/invitations/preview", { token })
        expect((await preview(first)).status).toBe(404)
        expect((await preview(latest)).status).toBe(200)
        expect((await ana.call("GET", path)).body.items).toHaveLength(1)

        expect((await ana.call("DELETE", `${path}/${second.id}`)).status).toBe(
            204,
        )
        expect((await preview(latest)).status).toBe(404)
    })

    test("um convite vencido não é aceito", async () => {
        const organization = await organizationOf(ana)
        const before = (
            await emailedTokens("bruno@example.com", "/invitations")
        ).length
        await invite(ana, organization, {
            email: "bruno@example.com",
            role: "viewer",
        })
        const token = await linkTo(
            "bruno@example.com",
            "/invitations",
            before + 1,
        )
        await db.query(
            "UPDATE invitations SET expires_at = now() WHERE organization_id = $1",
            [organization],
        )
        expect(
            (await bruno.call("POST", "/invitations/accept", { token })).status,
        ).toBe(404)
        const list = await ana.call(
            "GET",
            `/organizations/${organization}/invitations`,
        )
        expect(list.body.items[0].expired).toBe(true)
    })

    test("só quem administra convida, e só um proprietário convida outro", async () => {
        const organization = await organizationOf(ana)
        const path = `/organizations/${organization}/members/${bruno.id}`
        const body = { email: newEmail(), role: "viewer" }
        expect((await invite(bruno, organization, body)).status).toBe(404)
        await ana.call("PUT", path, { role: "operator" })
        expect((await invite(bruno, organization, body)).status).toBe(403)
        const list = `/organizations/${organization}/invitations`
        expect((await bruno.call("GET", list)).status).toBe(403)

        await ana.call("PUT", path, { role: "admin" })
        expect((await invite(bruno, organization, body)).status).toBe(201)
        expect(
            (await invite(bruno, organization, { ...body, role: "owner" }))
                .status,
        ).toBe(403)
        const again = await invite(ana, organization, {
            email: "bruno@example.com",
            role: "viewer",
        })
        expect(again.body.error.code).toBe("already_member")
    })
})
