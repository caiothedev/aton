import type { FastifyInstance, FastifyRequest } from "fastify"
import { Type, type Static } from "typebox"
import { ApiError } from "./errors.ts"
import type { Accounts } from "./identity.ts"

const WINDOW_MS = 15 * 60_000
const FAILURES_PER_ACCOUNT = 10
/** Por endereço de rede. O dashboard conta como um só. */
const NEW_ACCOUNTS = 60

/** Conta tentativas em uma janela de tempo, na memória deste processo. */
export class Attempts {
    #entries = new Map<string, { count: number; until: number }>()
    #limit: number
    #now: () => number

    constructor(limit: number, now: () => number = Date.now) {
        this.#limit = limit
        this.#now = now
    }

    /** Conta antes de tentar, para tentativas simultâneas não passarem do limite. */
    take(key: string) {
        const now = this.#now()
        for (const [other, { until }] of this.#entries)
            if (until <= now) this.#entries.delete(other)
        const entry = this.#entries.get(key) ?? {
            count: 0,
            until: now + WINDOW_MS,
        }
        if (entry.count >= this.#limit)
            throw new ApiError(
                429,
                "too_many_attempts",
                "Muitas tentativas; espere 15 minutos e tente de novo",
            )
        entry.count++
        this.#entries.set(key, entry)
    }

    forget(key: string) {
        this.#entries.delete(key)
    }

    /** Desfaz uma tentativa que não chegou a ser avaliada. */
    giveBack(key: string) {
        const entry = this.#entries.get(key)
        if (entry) entry.count--
    }
}

const Credentials = Type.Object(
    {
        email: Type.String({ minLength: 3, maxLength: 254 }),
        password: Type.String({ minLength: 1, maxLength: 128 }),
    },
    { additionalProperties: false },
)
const NewAccount = Type.Object(
    {
        name: Type.String({ minLength: 1, maxLength: 120, pattern: "\\S" }),
        email: Type.String({ format: "email", maxLength: 254 }),
        password: Type.String({ minLength: 12, maxLength: 128 }),
    },
    { additionalProperties: false },
)

function sessionOf({ headers }: FastifyRequest): string {
    const token = /^Bearer ([^\s]+)$/i.exec(headers.authorization ?? "")?.[1]
    if (!token)
        throw new ApiError(401, "unauthenticated", "Envie o token da sessão")
    return token
}

/**
 * Entrar e sair. Ficam fora de /api/v1 para o repasse do dashboard não as alcançar:
 * o token de sessão nunca deve chegar ao navegador.
 */
export async function accountRoutes(
    app: FastifyInstance,
    { accounts }: { accounts: Accounts },
) {
    const failures = new Attempts(FAILURES_PER_ACCOUNT)
    const created = new Attempts(NEW_ACCOUNTS)
    app.addHook("onRequest", async (_, reply) => {
        reply.header("cache-control", "no-store")
    })

    app.post<{ Body: Static<typeof Credentials> }>(
        "/sign-in",
        { schema: { hide: true, body: Credentials } },
        async ({ body }) => {
            const email = body.email.trim().toLowerCase()
            failures.take(email)
            try {
                const session = await accounts.signIn(email, body.password)
                failures.forget(email)
                return { session_token: session }
            } catch (error) {
                // Só a senha errada conta; o banco fora do ar, não.
                if (!(error instanceof ApiError) || error.status !== 401)
                    failures.giveBack(email)
                throw error
            }
        },
    )
    app.post<{ Body: Static<typeof NewAccount> }>(
        "/sign-up",
        { schema: { hide: true, body: NewAccount } },
        async ({ body, ip }, reply) => {
            created.take(ip)
            const session = await accounts.signUp(
                body.name.trim(),
                body.email.toLowerCase(),
                body.password,
            )
            return reply.status(201).send({ session_token: session })
        },
    )
    app.post("/token", { schema: { hide: true } }, (request) =>
        accounts.accessToken(sessionOf(request)),
    )
    app.post(
        "/sign-out",
        { schema: { hide: true } },
        async (request, reply) => {
            await accounts.signOut(sessionOf(request))
            return reply.status(204).send()
        },
    )
}
