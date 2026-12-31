import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose"
import { beforeAll, describe, expect, test } from "vitest"
import { buildApp } from "../src/app.ts"
import { tokenVerifier, type Identity } from "../src/auth.ts"
import type { ChangeFeed } from "../src/changes.ts"
import { emails, resend } from "../src/email.ts"
import { loadConfig } from "../src/config.ts"
import { checkConfiguration } from "../src/configuration.ts"
import type { Database } from "../src/database.ts"
import { ApiError } from "../src/errors.ts"
import {
    databaseCheck,
    httpCheck,
    systemMonitor,
    type Checks,
} from "../src/health.ts"
import {
    AUDIENCE,
    ISSUER,
    signingKeys,
    type Accounts,
} from "../src/identity.ts"
import { LocalLimit, tooMany, type Limits } from "../src/limits.ts"
import { differ } from "../src/stream.ts"
import { checkPeriods } from "../src/tariffs.ts"
import { checkRange } from "../src/telemetry.ts"

const issuer = ISSUER
const audience = AUDIENCE

let trusted: CryptoKeyPair
let stranger: CryptoKeyPair

beforeAll(async () => {
    trusted = await generateKeyPair("RS256")
    stranger = await generateKeyPair("RS256")
})

function token(
    changes: { iss?: string; aud?: string; exp?: string } = {},
    key = trusted.privateKey,
) {
    return new SignJWT({ email: "ana@example.com", name: "Ana" })
        .setProtectedHeader({ alg: "RS256", kid: "k1" })
        .setSubject("ana")
        .setIssuer(changes.iss ?? issuer)
        .setAudience(changes.aud ?? audience)
        .setExpirationTime(changes.exp ?? "5m")
        .sign(key)
}

const PROXY_SECRET = "segredo-do-dashboard"

/** O mesmo que a versão do banco, sem os prazos. */
function memoryLimits(): Limits {
    const counts = new Map<string, number>()
    return {
        async take(key, limit) {
            const count = (counts.get(key) ?? 0) + 1
            counts.set(key, count)
            if (count > limit) throw tooMany(60)
        },
        giveBack: async (key) =>
            void counts.set(key, (counts.get(key) ?? 1) - 1),
        forget: async (key) => void counts.delete(key),
        remember: async (key) => void counts.set(key, 0),
        knows: async (key) => counts.has(key),
    }
}

async function app(
    database: Partial<Database> = {},
    keys?: Parameters<typeof tokenVerifier>[0]["keys"],
    watch: ChangeFeed["watch"] = () => () => {},
    accounts: Partial<Accounts> = {},
    checks: Partial<Checks> = {},
    requestsPerMinute = 1_000,
) {
    const jwk = { ...(await exportJWK(trusted.publicKey)), kid: "k1" }
    return buildApp({
        database: database as Database,
        accounts: accounts as Accounts,
        limits: memoryLimits(),
        sendEmail: async () => {},
        templates: emails("http://localhost:3000"),
        proxySecret: PROXY_SECRET,
        requestsPerMinute,
        broker: { disconnect: async () => true },
        changes: { start() {}, watch, close: async () => {} },
        monitor: systemMonitor(checks as Checks),
        verify: tokenVerifier({
            issuer,
            audience,
            keys: keys ?? createLocalJWKSet({ keys: [jwk] }),
        }),
    })
}

const bearer = (value: string) => ({ authorization: `Bearer ${value}` })

/** Banco que sempre falha com o erro dado. */
const failing = (error: object): Partial<Database> => ({
    asUser: () => Promise.reject(Object.assign(new Error("falhou"), error)),
})

describe("autenticação", () => {
    test("um token válido identifica o usuário", async () => {
        let seen: Identity | undefined
        const server = await app({
            asUser: async ({ identity }) => {
                seen = identity
                return { items: [], next: null } as never
            },
        })
        const response = await server.inject({
            url: "/api/v1/organizations",
            headers: bearer(await token()),
        })
        expect(response.statusCode).toBe(200)
        expect(seen).toEqual({
            issuer,
            subject: "ana",
            email: "ana@example.com",
            // O token não diz que foi confirmado.
            email_verified: false,
            name: "Ana",
            expires_at: expect.any(Number),
        })
    })

    test("tokens que não servem são recusados", async () => {
        const unsigned = [
            { alg: "none" },
            { iss: issuer, aud: audience, sub: "ana", exp: 9_999_999_999 },
        ]
            .map((part) =>
                Buffer.from(JSON.stringify(part)).toString("base64url"),
            )
            .join(".")
        const refused = {
            ausente: undefined,
            "sem assinatura": `${unsigned}.`,
            ilegível: "abc",
            vencido: await token({ exp: "-1m" }),
            "de outro emissor": await token({ iss: "http://outro.test" }),
            "para outra audiência": await token({ aud: "aton-web" }),
            "assinado por outra chave": await token({}, stranger.privateKey),
        }
        const server = await app()
        for (const [name, value] of Object.entries(refused)) {
            const response = await server.inject({
                url: "/api/v1/organizations",
                headers: value === undefined ? {} : bearer(value),
            })
            expect(response.statusCode, name).toBe(401)
            expect(response.headers["www-authenticate"], name).toBe("Bearer")
        }
    })

    test("sem as chaves a resposta é 503, não 401", async () => {
        const server = await app({}, () =>
            Promise.reject(new TypeError("fetch failed")),
        )
        const response = await server.inject({
            url: "/api/v1/me",
            headers: bearer(await token()),
        })
        expect(response.statusCode).toBe(503)
        expect(response.json().error.code).toBe("identity_unavailable")
    })

    test("toda rota documentada exige token", async () => {
        const server = await app()
        const { paths } = (
            await server.inject("/api/v1/openapi.json")
        ).json() as { paths: Record<string, Record<string, object>> }
        const routes = Object.entries(paths).flatMap(([path, methods]) =>
            Object.keys(methods).map((method) => ({ path, method })),
        )
        expect(routes.length).toBeGreaterThanOrEqual(8)
        for (const { path, method } of routes) {
            const response = await server.inject({
                method: method.toUpperCase() as "GET",
                url: path.replaceAll(/\{\w+\}/g, "x"),
            })
            expect(response.statusCode, `${method} ${path}`).toBe(401)
        }
    })
})

describe("contas", () => {
    const refused = () =>
        Promise.reject(new ApiError(401, "invalid_credentials", "Não"))
    const attempt = (email: string, password = "x", from?: string) => ({
        method: "POST" as const,
        url: "/api/auth/sign-in",
        payload: { email, password },
        ...(from && {
            headers: {
                "x-aton-proxy-secret": PROXY_SECRET,
                "x-aton-client-ip": from,
            },
        }),
    })
    const withPassword: Partial<Accounts> = {
        signIn: (_, password) =>
            password === "certa" ? Promise.resolve("s") : refused(),
    }

    test("depois de 10 senhas erradas, nem a certa entra", async () => {
        const server = await app({}, undefined, undefined, withPassword)
        for (let n = 0; n < 10; n++)
            expect(
                (await server.inject(attempt("Ana@example.com"))).statusCode,
            ).toBe(401)
        const blocked = await server.inject(attempt("ana@example.com", "certa"))
        expect(blocked.statusCode).toBe(429)
        expect(blocked.headers["retry-after"]).toBe("60")
        const other = await server.inject(attempt("bia@example.com", "certa"))
        expect(other.json()).toEqual({ session_token: "s" })
        expect(other.headers["cache-control"]).toBe("no-store")
    })

    test("o banco fora do ar não conta como senha errada", async () => {
        const server = await app({}, undefined, undefined, {
            signIn: () => Promise.reject(new ApiError(503, "x", "x")),
        })
        for (let n = 0; n < 12; n++)
            expect((await server.inject(attempt("a@b.co"))).statusCode).toBe(
                503,
            )
    })

    test("quem erra a senha dos outros não tranca a conta deles", async () => {
        const server = await app({}, undefined, undefined, withPassword)
        const status = async (...args: Parameters<typeof attempt>) =>
            (await server.inject(attempt(...args))).statusCode
        const email = "ana@example.com"
        expect(await status(email, "certa", "10.0.0.1")).toBe(200)
        // Vários endereços, cada um dentro do próprio limite, esgotam o da conta.
        for (let n = 0; n < 100; n++)
            expect(await status(email, "x", `10.1.0.${n % 20}`)).toBe(401)
        expect(await status(email, "certa", "10.2.0.1")).toBe(429)
        // De onde Ana já entrou, ela continua entrando.
        expect(await status(email, "certa", "10.0.0.1")).toBe(200)
    })

    test("o endereço informado sem o segredo do dashboard é ignorado", async () => {
        const server = await app({}, undefined, undefined, withPassword)
        const forged = (n: number) => ({
            ...attempt("ana@example.com"),
            headers: {
                "x-aton-proxy-secret": "outro",
                "x-aton-client-ip": `10.0.0.${n}`,
                "x-forwarded-for": `10.0.0.${n}`,
            },
        })
        for (let n = 0; n < 10; n++) await server.inject(forged(n))
        expect((await server.inject(forged(11))).statusCode).toBe(429)
    })

    test("pedir uma senha nova responde igual com e sem conta, até o limite", async () => {
        const asked: string[] = []
        const server = await app({}, undefined, undefined, {
            requestPasswordReset: async (email) => void asked.push(email),
        })
        const ask = () =>
            server.inject({
                method: "POST",
                url: "/api/auth/password-reset",
                payload: { email: "Ninguem@example.com" },
            })
        for (let n = 0; n < 5; n++) {
            const response = await ask()
            expect(response.statusCode).toBe(202)
            expect(response.body).toBe("")
        }
        expect((await ask()).statusCode).toBe(429)
        expect(asked).toEqual(Array(5).fill("ninguem@example.com"))
    })

    test("pedir um access token ou sair exige a sessão", async () => {
        const server = await app()
        for (const url of ["/api/auth/token", "/api/auth/sign-out"])
            expect(
                (await server.inject({ method: "POST", url })).statusCode,
            ).toBe(401)
    })

    test("uma chave desconhecida recarrega a lista, mas não a cada token", async () => {
        const jwk = await exportJWK(trusted.publicKey)
        let now = 0
        let loads = 0
        let kid = "k0"
        const keys = signingKeys(
            async () => (loads++, { keys: [{ ...jwk, kid }] }),
            () => now,
        )
        const server = await app({ asUser: async () => ({}) as never }, keys)
        const status = async () =>
            (
                await server.inject({
                    url: "/api/v1/me",
                    headers: bearer(await token()),
                })
            ).statusCode
        expect(await status()).toBe(401)
        expect(await status()).toBe(401)
        expect(loads).toBe(1)
        kid = "k1"
        now = 30_000
        expect(await status()).not.toBe(401)
        expect(loads).toBe(2)
    })
})

describe("limites de uso", () => {
    test("passar do limite por minuto recebe 429, sem afetar os outros", async () => {
        const server = await app(
            { asUser: async () => ({ items: [], next: null }) as never },
            undefined,
            undefined,
            {},
            {},
            3,
        )
        const status = async (value: string) =>
            (
                await server.inject({
                    url: "/api/v1/organizations",
                    headers: bearer(value),
                })
            ).statusCode
        const ana = await token()
        for (let n = 0; n < 3; n++) expect(await status(ana)).toBe(200)
        expect(await status(ana)).toBe(429)
    })

    test("a contagem recomeça depois da janela", () => {
        let now = 0
        const limit = new LocalLimit(1, 1_000, () => now)
        limit.check("a")
        limit.count("a")
        limit.check("b")
        expect(() => limit.check("a")).toThrow("Requisições demais")
        now = 1_000
        limit.check("a")
    })
})

describe("e-mail", () => {
    const message = emails("https://aton.test").verification(
        "ana@example.com",
        "a+b",
    )

    /** Servidor que responde com cada status, na ordem, e guarda o que recebeu. */
    async function provider(statuses: number[]) {
        const received: { headers: object; body: string }[] = []
        const server = createServer(async (request, response) => {
            let body = ""
            for await (const chunk of request) body += chunk
            received.push({ headers: request.headers, body })
            response.statusCode = statuses[received.length - 1] ?? 500
            response.end("{}")
        })
        await new Promise<void>((resolve) =>
            server.listen(0, "127.0.0.1", resolve),
        )
        const { port } = server.address() as AddressInfo
        const failures: Error[] = []
        const send = resend({
            apiKey: "chave",
            from: "Aton <aton@example.com>",
            url: `http://127.0.0.1:${port}`,
            onFailure: (error) => failures.push(error),
            wait: async () => {},
        })
        return { received, failures, send, close: () => server.close() }
    }

    test("repete uma falha passageira com a mesma chave", async () => {
        const { received, failures, send, close } = await provider([
            500, 429, 200,
        ])
        await send(message)
        close()
        expect(failures).toEqual([])
        expect(received).toHaveLength(3)
        const keys = received.map(
            ({ headers }) => (headers as any)["idempotency-key"],
        )
        expect(new Set(keys).size).toBe(1)
        expect(received[2]!.headers).toMatchObject({
            authorization: "Bearer chave",
        })
        expect(JSON.parse(received[2]!.body)).toMatchObject({
            from: "Aton <aton@example.com>",
            to: ["ana@example.com"],
            subject: "Confirme o seu e-mail no Aton",
            text: expect.stringContaining(
                "https://aton.test/auth/verify?token=a%2Bb",
            ),
        })
    })

    test("não repete uma recusa e avisa quem pediu", async () => {
        const { received, failures, send, close } = await provider([403])
        await expect(send(message)).rejects.toMatchObject({
            status: 503,
            code: "email_unavailable",
        })
        close()
        expect(received).toHaveLength(1)
        expect(failures).toHaveLength(1)
    })

    test("nomes de usuários não viram HTML nem cabeçalhos", () => {
        const { html, subject } = emails("https://aton.test").invitation(
            "bia@example.com",
            "t",
            {
                organization: "Sol\r\nBcc: x@example.com",
                inviter: '<img src="x">',
                role: "Leitor",
            },
        )
        expect(html).not.toContain("<img")
        expect(subject).not.toMatch(/[\r\n]/)
    })
})

describe("erros", () => {
    test.each([
        ["política do banco", { code: "42501" }, 403, "forbidden"],
        ["último proprietário", { code: "AT001" }, 409, "last_owner"],
        ["banco reiniciando", { code: "57P01" }, 503, "unavailable"],
        ["banco fora do ar", { code: "ECONNREFUSED" }, 503, "unavailable"],
        ["valor recusado pelo banco", { code: "22P02" }, 400, "invalid_value"],
        ["defeito em um cálculo", { code: "22012" }, 500, "internal"],
        ["inesperado", { code: "42601" }, 500, "internal"],
    ])("%s", async (_, error, status, code) => {
        const server = await app(failing(error))
        const response = await server.inject({
            url: "/api/v1/me",
            headers: bearer(await token()),
        })
        expect(response.statusCode).toBe(status)
        const body = response.json()
        expect(body.error.code).toBe(code)
        expect(body.error.message).not.toContain("falhou")
        expect(body.error.request_id).toBe(response.headers["x-request-id"])
    })

    test("entradas inválidas são recusadas antes do banco", async () => {
        const server = await app()
        const headers = bearer(await token())
        const invalid = [
            { id: "Org 1", name: "Nome" },
            { id: "org_1", name: "   " },
            { id: "org_1" },
            { id: "org_1", name: "Nome", role: "owner" },
        ]
        for (const payload of invalid) {
            const response = await server.inject({
                method: "POST",
                url: "/api/v1/organizations",
                headers,
                payload,
            })
            expect(response.statusCode, JSON.stringify(payload)).toBe(400)
        }
        const response = await server.inject({
            url: "/api/v1/organizations?limit=101",
            headers,
        })
        expect(response.statusCode).toBe(400)
    })
})

test("a configuração aponta todas as variáveis que faltam", () => {
    expect(() => loadConfig({ DATABASE_URL: "x" })).toThrow(
        "AUTH_DATABASE_URL, AUTH_SECRET, WEB_URL",
    )
})

describe("saúde do sistema", () => {
    test("responde mesmo com o banco fora do ar", async () => {
        const server = await app(
            failing({ code: "ECONNREFUSED" }),
            undefined,
            undefined,
            {},
            { timescaledb: async () => "unreachable", emqx: async () => "ok" },
        )
        const response = await server.inject({
            url: "/api/v1/system/health",
            headers: bearer(await token()),
        })
        expect(response.statusCode).toBe(200)
        expect(response.json()).toEqual({
            checked_at: expect.any(String),
            services: [
                { service: "api", status: "ok" },
                { service: "timescaledb", status: "unreachable" },
                { service: "emqx", status: "ok" },
            ],
        })
    })

    test("distingue quem não está pronto de quem não responde", async () => {
        const service = createServer((request, response) => {
            response.statusCode = request.url === "/pronto" ? 200 : 503
            response.end()
        }).listen(0, "127.0.0.1")
        await new Promise((resolve) => service.once("listening", resolve))
        const url = `http://127.0.0.1:${(service.address() as AddressInfo).port}`
        expect(await httpCheck(`${url}/pronto`)()).toBe("ok")
        expect(await httpCheck(`${url}/outro`)()).toBe("not_ready")
        service.closeAllConnections()
        await new Promise((resolve) => service.close(resolve))
        expect(await httpCheck(`${url}/pronto`)()).toBe("unreachable")
    })

    test("um banco que não termina de responder não segura a resposta", async () => {
        const silent = () => new Promise<void>(() => {})
        expect(await databaseCheck(silent, 10)()).toBe("unreachable")
        expect(await databaseCheck(async () => {})()).toBe("ok")
        expect(await databaseCheck(() => Promise.reject(new Error()))()).toBe(
            "unreachable",
        )
    })

    test("consultas próximas custam uma verificação só", async () => {
        let time = 0
        let count = 0
        const monitor = systemMonitor(
            {
                emqx: async () => {
                    count++
                    return "ok"
                },
            } as Partial<Checks> as Checks,
            () => time,
        )
        await Promise.all([monitor.read(), monitor.read()])
        time = 4_999
        await monitor.read()
        expect(count).toBe(1)
        time = 5_000
        await monitor.read()
        expect(count).toBe(2)
    })
})

describe("tempo real", () => {
    const url = "/api/v1/organizations/o/sites/s/stream"
    const state = (soc: number) =>
        ({ asset_id: "b", measurements: { soc_percent: soc } }) as never
    const alert = (changes = {}) =>
        ({
            id: "a1",
            resolved_at: null,
            acknowledged_at: null,
            ...changes,
        }) as never

    test("só o que mudou é enviado de novo", () => {
        const updates = differ()
        expect(updates.next({ states: [state(1)], alerts: [alert()] })).toMatch(
            /^event: state\ndata: .*\n\nevent: alert\ndata: .*\n\n$/,
        )
        expect(updates.next({ states: [state(1)], alerts: [alert()] })).toBe("")
        expect(updates.next({ states: [state(2)], alerts: [alert()] })).toMatch(
            /^event: state\n.*2\}\}\n\n$/,
        )
    })

    test("um alerta é acompanhado até ser resolvido e reconhecido", () => {
        const updates = differ()
        updates.next({ states: [], alerts: [alert()] })
        updates.next({ states: [], alerts: [alert({ resolved_at: "x" })] })
        expect(updates.followed()).toEqual(["a1"])
        const done = { resolved_at: "x", acknowledged_at: "y" }
        expect(updates.next({ states: [], alerts: [alert(done)] })).not.toBe("")
        expect(updates.followed()).toEqual([])
    })

    test("avisa e fecha quando o token vence, e para de ouvir mudanças", async () => {
        let watching = 0
        const server = await app(
            {
                asUser: async () =>
                    ({ states: [state(1)], alerts: [] }) as never,
            },
            undefined,
            () => {
                watching++
                return () => watching--
            },
        )
        const response = await server.inject({
            url,
            headers: bearer(await token({ exp: "2s" })),
        })
        expect(response.headers["content-type"]).toBe("text/event-stream")
        expect(response.body).toMatch(
            /^retry: 2000\n\nevent: state\n.*\n\nevent: ready\n[^]*event: token_expired\ndata: \{\}\n\n$/,
        )
        await expect.poll(() => watching).toBe(0)
    })

    test("um erro antes de começar tem o status certo e libera a conexão", async () => {
        const server = await app(failing({ code: "57P01" }))
        const headers = bearer(await token())
        // Mais do que o limite por usuário: nenhuma pode ficar presa.
        for (let n = 0; n < 12; n++)
            expect((await server.inject({ url, headers })).statusCode).toBe(503)
    })

    test("há um limite de conexões por usuário, e fechar a API encerra todas", async () => {
        const server = await app({
            asUser: async () => ({ states: [], alerts: [] }) as never,
        })
        await server.listen({ port: 0, host: "127.0.0.1" })
        const { port } = server.server.address() as AddressInfo
        const headers = bearer(await token())
        const connect = () =>
            fetch(`http://127.0.0.1:${port}${url}`, { headers })
        const open = await Promise.all(Array.from({ length: 10 }, connect))
        expect(open.map(({ status }) => status)).toEqual(Array(10).fill(200))
        expect((await connect()).status).toBe(429)
        await open[0]?.body?.cancel()
        await expect
            .poll(async () => {
                const response = await connect()
                open[0] = response
                return response.status
            })
            .toBe(200)

        const bodies = open.map((response) => response.text())
        const start = Date.now()
        const closed = server.close()
        for (const body of await Promise.all(bodies))
            expect(body).toContain("event: ready")
        expect(Date.now() - start).toBeLessThan(1_000)
        // O fetch pode ter aberto uma conexão que não usou.
        server.server.closeAllConnections()
        await closed
    })
})

describe("tarifas", () => {
    const period = (changes = {}) => ({
        name: "Ponta",
        days: [1, 2, 3, 4, 5],
        start_time: "18:00",
        end_time: "21:00",
        import_price_per_kwh: 1.9,
        ...changes,
    })

    test("períodos vizinhos ou em dias diferentes não se sobrepõem", () => {
        checkPeriods([
            period(),
            period({ start_time: "21:00", end_time: "24:00" }),
            period({ days: [6, 7] }),
        ])
    })

    test.each([
        [
            "sobrepostos",
            [period(), period({ start_time: "20:59", end_time: "22:00" })],
        ],
        ["invertido", [period({ start_time: "22:00", end_time: "06:00" })]],
        ["vazio", [period({ end_time: "18:00" })]],
    ])("%s são recusados", (_, periods) => {
        expect(() => checkPeriods(periods)).toThrow()
    })

    test("um preço nulo é recusado, não vira zero", async () => {
        const server = await app()
        const response = await server.inject({
            method: "PUT",
            url: "/api/v1/organizations/o/sites/s/tariffs/2026-01-01",
            headers: bearer(await token()),
            payload: {
                name: "Branca",
                currency: "BRL",
                import_price_per_kwh: 0.8,
                export_price_per_kwh: null,
                periods: [],
            },
        })
        expect(response.statusCode).toBe(400)
    })
})

test("o período de uma consulta tem ordem e tamanho máximo", () => {
    const start = "2026-01-01T00:00:00-03:00"
    checkRange(start, "2026-01-08T03:00:00Z", 7)
    for (const end of [
        start,
        "2025-12-31T00:00:00Z",
        "2026-01-08T03:00:01Z",
        "sem data",
    ])
        expect(() => checkRange(start, end, 7), end).toThrow()
})

test("os limites precisam ser do tipo do equipamento e coerentes", () => {
    checkConfiguration("BATTERY_SYSTEM", {
        min_soc_percent: 10,
        max_soc_percent: 95,
    })
    checkConfiguration("SMART_METER", {})
    expect(() =>
        checkConfiguration("BATTERY_SYSTEM", {
            min_soc_percent: 95,
            max_soc_percent: 10,
        }),
    ).toThrow("min_soc_percent")
    expect(() =>
        checkConfiguration("GRID_CONNECTION", { capacity_kwh: 10 }),
    ).toThrow("não se aplica")
})
