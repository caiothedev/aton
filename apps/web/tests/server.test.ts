import { describe, expect, test, vi } from "vitest"
import { loadConfig } from "../src/server/config.ts"
import { apiPath, isSameOrigin, safeReturnTo } from "../src/server/requests.ts"
import {
    SessionEnded,
    SessionStore,
    type Tokens,
} from "../src/server/sessions.ts"

const MINUTE = 60_000
const web = new URL("http://127.0.0.1:3000")

function store(renew: (refresh: string) => Promise<Tokens>) {
    const clock = { now: 0 }
    return { clock, sessions: new SessionStore(renew, () => clock.now) }
}
const tokens = (access: string, expiresAt: number, refresh?: string) => ({
    access,
    refresh,
    id: undefined,
    expiresAt,
})

describe("sessões", () => {
    test("requisições simultâneas renovam o token uma vez só", async () => {
        const renew = vi.fn(async () => tokens("novo", 10 * MINUTE))
        const { clock, sessions } = store(renew)
        const id = sessions.create(tokens("velho", 5 * MINUTE, "r1"))
        expect(await sessions.accessToken(id)).toBe("velho")

        clock.now = 4.9 * MINUTE
        const all = await Promise.all(
            Array.from({ length: 5 }, () => sessions.accessToken(id)),
        )
        expect(all).toEqual(Array(5).fill("novo"))
        expect(renew).toHaveBeenCalledTimes(1)

        // O provedor não devolveu outro refresh token: o antigo continua valendo.
        clock.now = 9.9 * MINUTE
        await sessions.accessToken(id)
        expect(renew).toHaveBeenLastCalledWith("r1")
    })

    test("acaba quando o provedor recusa, mas não quando ele está fora", async () => {
        let failure: Error = new Error("fora do ar")
        const { clock, sessions } = store(() => Promise.reject(failure))
        const id = sessions.create(tokens("a", MINUTE, "r"))
        clock.now = MINUTE
        await expect(sessions.accessToken(id)).rejects.toThrow("fora do ar")
        failure = new SessionEnded()
        expect(await sessions.accessToken(id)).toBeUndefined()
        expect(sessions.end(id)).toBeUndefined()
    })

    test("sair durante uma renovação não devolve o token novo", async () => {
        let finish = (_: Tokens) => {}
        const { sessions } = store(
            () => new Promise((resolve) => (finish = resolve)),
        )
        const id = sessions.create(tokens("a", 0, "r"))
        const pending = sessions.accessToken(id)
        sessions.end(id)
        finish(tokens("b", MINUTE))
        expect(await pending).toBeUndefined()
    })

    test("vence parada por 1 hora ou depois de 12 horas", async () => {
        const { clock, sessions } = store(async () => tokens("a", Infinity))
        const idle = sessions.create(tokens("a", Infinity))
        const busy = sessions.create(tokens("a", Infinity))
        for (let n = 1; n <= 14; n++) {
            clock.now = n * 50 * MINUTE
            expect(await sessions.accessToken(busy), `${n}`).toBe("a")
        }
        expect(await sessions.accessToken(idle)).toBeUndefined()
        clock.now = 12 * 60 * MINUTE + 1
        expect(await sessions.accessToken(busy)).toBeUndefined()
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
    for (const origin of [undefined, "null", "http://127.0.0.1:3001"])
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
    expect(() => loadConfig({ WEB_URL: web.href } as never)).toThrow(
        "OIDC_ISSUER, API_URL",
    )
})
