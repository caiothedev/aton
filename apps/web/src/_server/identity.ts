import { headers } from "next/headers"
import { config } from "./config.ts"
import { SessionEnded, type Tokens } from "./sessions.ts"

const TIMEOUT_MS = 10_000

/** Recusa cuja mensagem pode ir para a tela. */
export class IdentityError extends Error {
    readonly code: string

    constructor(code: string, message: string) {
        super(message)
        this.code = code
    }
}

/** Quem está do outro lado, para os limites da API não juntarem todos os usuários. */
async function clientHeaders(): Promise<Record<string, string>> {
    const { trustProxy, proxySecret } = config()
    if (!trustProxy) return {}
    // O proxy acrescenta no fim; o começo pode ter vindo do próprio cliente.
    const address = (await headers())
        .get("x-forwarded-for")
        ?.split(",")
        .at(-1)
        ?.trim()
    return address
        ? { "x-aton-proxy-secret": proxySecret, "x-aton-client-ip": address }
        : {}
}

async function call(
    path: string,
    options: {
        body?: object
        session?: string
        from?: Record<string, string>
    },
): Promise<Response> {
    const { body, session, from } = options
    return fetch(`${config().apiUrl}/api/auth/${path}`, {
        method: "POST",
        headers: {
            ...from,
            ...(body && { "content-type": "application/json" }),
            ...(session && { authorization: `Bearer ${session}` }),
        },
        ...(body && { body: JSON.stringify(body) }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
    })
}

/** Falha com IdentityError quando a API explica o motivo. */
async function ask(
    path: string,
    options: { body?: object; session?: string },
): Promise<Response> {
    const response = await call(path, {
        ...options,
        from: await clientHeaders(),
    })
    if (response.ok) return response
    const { error } = (await response.json().catch(() => ({}))) as {
        error?: { code: string; message: string }
    }
    if (error && (response.status < 500 || error.code === "email_unavailable"))
        throw new IdentityError(
            error.code,
            // A mensagem de validação descreve o esquema, em inglês.
            error.code === "invalid_request"
                ? "Confira os dados informados."
                : `${error.message}.`,
        )
    throw new Error(`API: ${path}: HTTP ${response.status}`)
}

async function start(path: string, body: object): Promise<Tokens> {
    const response = await ask(path, { body })
    const { session_token } = (await response.json()) as {
        session_token: string
    }
    return renew(session_token)
}

export const signIn = (email: string, password: string) =>
    start("sign-in", { email, password })

export const signUp = (name: string, email: string, password: string) =>
    start("sign-up", { name, email, password })

export const requestPasswordReset = (email: string) =>
    ask("password-reset", { body: { email } })

export const resetPassword = (token: string, password: string) =>
    ask("new-password", { body: { token, password } })

export const verifyEmail = (token: string) =>
    ask("verify-email", { body: { token } })

export const sendVerification = (session: string) =>
    ask("verification", { session })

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
