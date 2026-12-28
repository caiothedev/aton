import { config } from "./config.ts"
import { SessionEnded, type Tokens } from "./sessions.ts"

const TIMEOUT_MS = 10_000

/** Recusa cuja mensagem pode ir para a tela. */
export class IdentityError extends Error {}

async function call(
    path: string,
    options: { body?: object; session?: string },
): Promise<Response> {
    const { body, session } = options
    return fetch(`${config().apiUrl}/api/auth/${path}`, {
        method: "POST",
        headers: {
            ...(body && { "content-type": "application/json" }),
            ...(session && { authorization: `Bearer ${session}` }),
        },
        ...(body && { body: JSON.stringify(body) }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
    })
}

async function start(path: string, body: object): Promise<Tokens> {
    const response = await call(path, { body })
    if (response.status >= 400 && response.status < 500) {
        const { error } = (await response.json()) as {
            error: { code: string; message: string }
        }
        throw new IdentityError(
            // A mensagem de validação descreve o esquema, em inglês.
            error.code === "invalid_request"
                ? "Confira os dados informados."
                : `${error.message}.`,
        )
    }
    if (!response.ok) throw new Error(`API: ${path}: HTTP ${response.status}`)
    const { session_token } = (await response.json()) as {
        session_token: string
    }
    return renew(session_token)
}

export const signIn = (email: string, password: string) =>
    start("sign-in", { email, password })

export const signUp = (name: string, email: string, password: string) =>
    start("sign-up", { name, email, password })

/** Access token novo enquanto a sessão valer na API. */
export async function renew(session: string): Promise<Tokens> {
    const response = await call("token", { session })
    if (response.status === 401) throw new SessionEnded()
    if (!response.ok) throw new Error(`API: token: HTTP ${response.status}`)
    const token = (await response.json()) as {
        access_token: string
        expires_at: string
    }
    return {
        access: token.access_token,
        session,
        expiresAt: Date.parse(token.expires_at),
    }
}

export async function signOut(session: string): Promise<void> {
    const response = await call("sign-out", { session })
    if (!response.ok) throw new Error(`API: sign-out: HTTP ${response.status}`)
}
