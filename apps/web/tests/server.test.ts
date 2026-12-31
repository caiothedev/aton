import { describe, expect, test, vi } from "vitest"
import { loadConfig } from "@/_server/config.ts"
import { apiPath, isSameOrigin, safeReturnTo } from "@/_server/requests.ts"
import { SessionEnded, SessionStore, type Tokens } from "@/_server/sessions.ts"

const MINUTE = 60_000
const web = new URL("http://localhost:3000")

const SECRET = "segredo"

function store(renew: (session: string) => Promise<Tokens>, secret = SECRET) {
    const clock = { now: 0 }
    return {
        clock,
        sessions: new SessionStore(
            renew,
            () => secret,
            () => clock.now,
        ),
    }
}
const tokens = (access: string, expiresAt: number, session = "s1") => ({
    access,
    session,
    expiresAt,
})

describe("sessões", () => {
    test("requisições simultâneas renovam o token uma vez só", async () => {
        const renew = vi.fn(async () => tokens("novo", 10 * MINUTE))
        const { clock, sessions } = store(renew)
        const cookie = sessions.create(tokens("velho", 5 * MINUTE))
        expect(await sessions.accessToken(cookie)).toBe("velho")

        clock.now = 4.9 * MINUTE
        const all = await Promise.all(
            Array.from({ length: 5 }, () => sessions.accessToken(cookie)),
        )
        expect(all).toEqual(Array(5).fill("novo"))
        expect(renew).toHaveBeenCalledTimes(1)
        expect(renew).toHaveBeenLastCalledWith("s1")
    })

    test("vale em outra instância e depois de um reinício", async () => {
        const cookie = store(vi.fn()).sessions.create(tokens("a", MINUTE))
        const renew = vi.fn(async () => tokens("b", 5 * MINUTE))
        const other = store(renew).sessions
        expect(other.has(cookie)).toBe(true)
        expect(
            await Promise.all([
                other.accessToken(cookie),
                other.accessToken(cookie),
            ]),
        ).toEqual(["b", "b"])
        expect(renew).toHaveBeenCalledTimes(1)
    })

    test("o cookie não mostra a sessão e não pode ser alterado", async () => {
        const { sessions } = store(vi.fn())
        const cookie = sessions.create(tokens("a", 5 * MINUTE, "sessao-da-api"))
        const bytes = Buffer.from(cookie, "base64url")
        expect(bytes.toString("latin1")).not.toContain("sessao")
        bytes[bytes.length - 1]! ^= 1
        const outro = store(vi.fn(), "outro segredo").sessions
        for (const value of [
            undefined,
            "",
            "abc",
            "sessao-da-api",
            bytes.toString("base64url"),
        ]) {
            expect(sessions.has(value), String(value)).toBe(false)
            expect(await sessions.accessToken(value)).toBeUndefined()
        }
        expect(outro.has(cookie)).toBe(false)
    })

    test("acaba quando a API recusa, mas não quando ela está fora", async () => {
        let failure: Error = new Error("fora do ar")
        const { clock, sessions } = store(() => Promise.reject(failure))
        const cookie = sessions.create(tokens("a", MINUTE))
        clock.now = MINUTE
        await expect(sessions.accessToken(cookie)).rejects.toThrow("fora do ar")
        failure = new SessionEnded()
        expect(await sessions.accessToken(cookie)).toBeUndefined()
    })

    test("sair durante uma renovação não devolve o token novo", async () => {
        let finish = (_: Tokens) => {}
        const { sessions } = store(
            () => new Promise((resolve) => (finish = resolve)),
        )
        const cookie = sessions.create(tokens("a", 0))
        const pending = sessions.accessToken(cookie)
        expect(sessions.end(cookie)).toBe("s1")
        finish(tokens("b", MINUTE))
        expect(await pending).toBeUndefined()
    })

    test("depois de uma mudança na conta, o token é pedido de novo", async () => {
        const renew = vi.fn(async () => tokens("confirmado", 5 * MINUTE))
        const { sessions } = store(renew)
        const cookie = sessions.create(tokens("a", 5 * MINUTE))
        sessions.refresh(cookie)
        expect(await sessions.accessToken(cookie)).toBe("confirmado")
    })
})

test("depois do login, só volta para uma página do dashboard", () => {
    const back = (value: string | null) => safeReturnTo(value, web)
    expect(back("/organizations/o?x=1")).toBe("/organizations/o?x=1")
    for (const value of [
        null,
        "https://outro.test/a",
        "//outro.test/a",
        "/\\outro.test/a",
        "javascript:alert(1)",
        "/auth/logout",
        "http://",
    ])
        expect(back(value), String(value)).toBe("/")
    // O caminho não pode virar outro site ao ser resolvido de novo.
    for (const value of ["/.//outro.test", "/a/..//outro.test"])
        expect(new URL(back(value), web).origin, value).toBe(web.origin)
})

test("um envio sem origem ou de outro site é recusado", () => {
    const from = (origin?: string) =>
        isSameOrigin(
            new Request(web, { headers: origin ? { origin } : {} }),
            web,
        )
    expect(from(web.origin)).toBe(true)
    for (const origin of [undefined, "null", "http://localhost:3001"])
        expect(from(origin), String(origin)).toBe(false)
})

test("o repasse não sai da API pública", () => {
    expect(apiPath(["organizations", "o_1", "sites"])).toBe(
        "/api/v1/organizations/o_1/sites",
    )
    for (const segment of ["..", ".", "", "a/b", "%2e%2e", "a?b", "a\\b"])
        expect(apiPath(["organizations", segment]), segment).toBeUndefined()
})

test("a configuração aponta todas as variáveis que faltam", () => {
    expect(() => loadConfig({} as never)).toThrow(
        "WEB_URL, API_URL, WEB_SESSION_SECRET, API_PROXY_SECRET",
    )
})
