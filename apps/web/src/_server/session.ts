import { cookies } from "next/headers"
import { config } from "./config.ts"
import { renew } from "./identity.ts"
import { MAX_AGE_MS, SessionStore } from "./sessions.ts"

export const SESSION_COOKIE = "aton_session"

// Páginas e rotas são compiladas em módulos separados, que dividem o mesmo cache.
const shared = globalThis as typeof globalThis & { atonSessions?: SessionStore }
export const sessions = (shared.atonSessions ??= new SessionStore(
    renew,
    () => config().sessionSecret,
))

const base = () => ({
    httpOnly: true,
    // Vai junto ao abrir um link, mas não em envios de outros sites.
    sameSite: "lax" as const,
    secure: config().webUrl.protocol === "https:",
})
export const sessionCookie = () => ({
    ...base(),
    path: "/",
    maxAge: MAX_AGE_MS / 1000,
})

export const sessionId = async () =>
    (await cookies()).get(SESSION_COOKIE)?.value
