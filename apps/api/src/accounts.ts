import type { FastifyInstance, FastifyRequest } from "fastify"
import { Type, type Static } from "typebox"
import { ApiError } from "./errors.ts"
import type { Accounts } from "./identity.ts"
import type { Limits } from "./limits.ts"

const QUARTER_HOUR_S = 15 * 60
const DAY_S = 24 * 3_600

/** Senhas erradas por conta, de um mesmo endereço. */
const FAILURES = 10
/** De um mesmo endereço, somando todas as contas que ele tentou. */
const FAILURES_PER_ADDRESS = 100
/**
 * Por conta, somando os endereços: contém um ataque distribuído. Não vale para um endereço
 * de onde a pessoa já entrou; senão, bastaria saber o e-mail dela para trancá-la do lado
 * de fora.
 */
const FAILURES_PER_ACCOUNT = 100
const KNOWN_ADDRESS_S = 30 * DAY_S
const NEW_ACCOUNTS = 20
/** Tokens inválidos enviados por um endereço. */
const LINKS = 30
/** E-mails que alguém recebe sem ter pedido. */
const EMAILS_PER_ACCOUNT = 5
const EMAILS_PER_ADDRESS = 30

const Credentials = Type.Object(
    {
        email: Type.String({ minLength: 3, maxLength: 254 }),
        password: Type.String({ minLength: 1, maxLength: 128 }),
    },
    { additionalProperties: false },
)
const Address = Type.Object(
    { email: Type.String({ format: "email", maxLength: 254 }) },
    { additionalProperties: false },
)
const LinkToken = Type.String({ minLength: 1, maxLength: 2_048 })
const Verification = Type.Object(
    { token: LinkToken },
    { additionalProperties: false },
)
const NewPassword = Type.Object(
    {
        token: LinkToken,
        password: Type.String({ minLength: 12, maxLength: 128 }),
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
    {
        accounts,
        limits,
        clientIp,
    }: {
        accounts: Accounts
        limits: Limits
        clientIp: (request: FastifyRequest) => string
    },
) {
    app.addHook("onRequest", async (_, reply) => {
        reply.header("cache-control", "no-store")
    })

    app.post<{ Body: Static<typeof Credentials> }>(
        "/sign-in",
        { schema: { hide: true, body: Credentials } },
        async (request) => {
            const { body } = request
            const email = body.email.trim().toLowerCase()
            const ip = clientIp(request)
            const known = `known:${email}:${ip}`
            const attempts: [key: string, limit: number][] = [
                [`login:${email}:${ip}`, FAILURES],
                [`login-address:${ip}`, FAILURES_PER_ADDRESS],
            ]
            if (!(await limits.knows(known)))
                attempts.push([`login-account:${email}`, FAILURES_PER_ACCOUNT])
            for (const [key, limit] of attempts)
                await limits.take(key, limit, QUARTER_HOUR_S)
            const giveBack = () =>
                Promise.all(attempts.map(([key]) => limits.giveBack(key)))
            let session: string
            try {
                session = await accounts.signIn(email, body.password)
            } catch (error) {
                // Só a senha errada conta; o banco fora do ar, não.
                if (!(error instanceof ApiError) || error.status !== 401)
                    await giveBack().catch(() => {})
                throw error
            }
            await giveBack()
            await limits.forget(`login:${email}:${ip}`)
            await limits.remember(known, KNOWN_ADDRESS_S)
            return { session_token: session }
        },
    )
    app.post<{ Body: Static<typeof NewAccount> }>(
        "/sign-up",
        { schema: { hide: true, body: NewAccount } },
        async (request, reply) => {
            const { body } = request
            await limits.take(
                `sign-up:${clientIp(request)}`,
                NEW_ACCOUNTS,
                QUARTER_HOUR_S,
            )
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
    app.post(
        "/verification",
        { schema: { hide: true } },
        async (request, reply) => {
            const session = sessionOf(request)
            await limits.take(
                `verification:${session}`,
                EMAILS_PER_ACCOUNT,
                QUARTER_HOUR_S,
            )
            await accounts.sendVerification(session)
            return reply.status(204).send()
        },
    )
    app.post<{ Body: Static<typeof Verification> }>(
        "/verify-email",
        { schema: { hide: true, body: Verification } },
        async (request, reply) => {
            await limits.take(
                `link:${clientIp(request)}`,
                LINKS,
                QUARTER_HOUR_S,
            )
            await accounts.verifyEmail(request.body.token)
            return reply.status(204).send()
        },
    )
    app.post<{ Body: Static<typeof Address> }>(
        "/password-reset",
        { schema: { hide: true, body: Address } },
        async (request, reply) => {
            const email = request.body.email.toLowerCase()
            // Iguais para um e-mail sem conta: o limite também não diz se ela existe.
            await limits.take(
                `reset-address:${clientIp(request)}`,
                EMAILS_PER_ADDRESS,
                QUARTER_HOUR_S,
            )
            await limits.take(
                `reset:${email}`,
                EMAILS_PER_ACCOUNT,
                QUARTER_HOUR_S,
            )
            await accounts.requestPasswordReset(email)
            return reply.status(202).send()
        },
    )
    app.post<{ Body: Static<typeof NewPassword> }>(
        "/new-password",
        { schema: { hide: true, body: NewPassword } },
        async (request, reply) => {
            await limits.take(
                `link:${clientIp(request)}`,
                LINKS,
                QUARTER_HOUR_S,
            )
            const { token, password } = request.body
            await accounts.resetPassword(token, password)
            return reply.status(204).send()
        },
    )
}
