import { cookies } from "next/headers"
import { config } from "./config.ts"
import { renew } from "./oidc.ts"
import { MAX_AGE_MS, SessionStore } from "./sessions.ts"

export const SESSION_COOKIE = "aton_session"

// Páginas e rotas são compiladas em módulos separados, que precisam da mesma memória.
const shared = globalThis as typeof globalThis & { atonSessions?: SessionStore }
export const sessions = (shared.atonSessions ??= new SessionStore(renew))

const base = () => ({
    httpOnly: true,
    // Vai junto ao voltar do provedor, mas não em envios de outros sites.
    sameSite: "lax" as const,
    secure: config().webUrl.protocol === "https:",
})
export const sessionCookie = () => ({
    ...base(),
    path: "/",
    maxAge: MAX_AGE_MS / 1000,
})
/** Uma tentativa por aba: o nome leva o `state` de cada uma. */
export const loginCookie = (state: string) => `aton_login_${state}`
export const loginCookieOptions = () => ({
    ...base(),
    path: "/auth/callback",
    maxAge: 600,
})

export const sessionId = async () =>
    (await cookies()).get(SESSION_COOKIE)?.value
