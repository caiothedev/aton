import { betterAuth, type BetterAuthOptions } from "better-auth"
import { APIError } from "better-auth/api"
import { bearer, jwt } from "better-auth/plugins"
import {
    createLocalJWKSet,
    decodeJwt,
    errors,
    type JSONWebKeySet,
    type JWTVerifyGetKey,
} from "jose"
import pg from "pg"
import type { emails, SendEmail } from "./email.ts"
import { ApiError } from "./errors.ts"
import { sharedLimits } from "./limits.ts"

/**
 * Identifica quem emitiu o token e, com o `sub`, a pessoa. É um nome, e não um
 * endereço, para mudar de domínio não separar ninguém das suas organizações.
 */
export const ISSUER = "aton"
export const AUDIENCE = "aton-api"

const HOUR_S = 3_600
/** Uma sessão parada por mais que isto acaba. */
const MAX_IDLE = "1 hour"
const KEYS_RELOAD_MS = 30_000
/** Número qualquer, que só esta trava usa. */
const KEY_LOCK = 7_301

/** Contas e sessões. O token de sessão só serve para pedir access tokens. */
export interface Accounts {
    signIn(email: string, password: string): Promise<string>
    signUp(name: string, email: string, password: string): Promise<string>
    accessToken(
        session: string,
    ): Promise<{ access_token: string; expires_at: string }>
    signOut(session: string): Promise<void>
    /** Reenvia a confirmação do e-mail desta sessão. */
    sendVerification(session: string): Promise<void>
    verifyEmail(token: string): Promise<void>
    /** Não diz se existe uma conta com este e-mail. */
    requestPasswordReset(email: string): Promise<void>
    /** Troca a senha e encerra todas as sessões da conta. */
    resetPassword(token: string, password: string): Promise<void>
}

/** Como entregar os tokens que a biblioteca cria. */
export interface Delivery {
    verification(email: string, token: string): Promise<void>
    passwordReset(email: string, token: string): Promise<void>
}

const times = { createdAt: "created_at", updatedAt: "updated_at" }

/** Separado para os testes compararem com a migração. */
export const authOptions = (
    database: pg.Pool,
    secret: string,
    delivery: Delivery,
) =>
    ({
        database,
        secret,
        // Nenhuma rota dela é exposta; só as funções são chamadas.
        baseURL: "http://aton-api.internal",
        telemetry: { enabled: false },
        logger: { level: "error" },
        emailAndPassword: {
            enabled: true,
            minPasswordLength: 12,
            maxPasswordLength: 128,
            resetPasswordTokenExpiresIn: HOUR_S,
            revokeSessionsOnPasswordReset: true,
            sendResetPassword: ({ user, token }) =>
                delivery.passwordReset(user.email, token),
            // Quem recebeu o link recebe e-mails neste endereço.
            onPasswordReset: async ({ user }) => {
                await database.query(
                    "UPDATE users SET email_verified = true WHERE id = $1",
                    [user.id],
                )
            },
        },
        emailVerification: {
            expiresIn: 24 * HOUR_S,
            sendVerificationEmail: ({ user, token }) =>
                delivery.verification(user.email, token),
        },
        // Sem prorrogação. O dashboard não guarda sessões: o prazo delas é este.
        session: {
            modelName: "sessions",
            expiresIn: 12 * HOUR_S,
            disableSessionRefresh: true,
            fields: {
                ...times,
                expiresAt: "expires_at",
                ipAddress: "ip_address",
                userAgent: "user_agent",
                userId: "user_id",
            },
        },
        user: {
            modelName: "users",
            fields: { ...times, emailVerified: "email_verified" },
        },
        account: {
            modelName: "accounts",
            fields: {
                ...times,
                accountId: "account_id",
                providerId: "provider_id",
                userId: "user_id",
                accessToken: "access_token",
                refreshToken: "refresh_token",
                idToken: "id_token",
                accessTokenExpiresAt: "access_token_expires_at",
                refreshTokenExpiresAt: "refresh_token_expires_at",
            },
        },
        verification: {
            modelName: "verifications",
            fields: { ...times, expiresAt: "expires_at" },
            // Quem ler o banco não consegue usar os links de troca de senha.
            storeIdentifier: "hashed",
        },
        advanced: { database: { generateId: "uuid" } },
        plugins: [
            bearer(),
            jwt({
                disableSettingJwtHeader: true,
                jwks: { keyPairConfig: { alg: "RS256" } },
                jwt: {
                    issuer: ISSUER,
                    audience: AUDIENCE,
                    expirationTime: "5m",
                    definePayload: ({ user }) => ({
                        email: user.email,
                        email_verified: user.emailVerified,
                        name: user.name,
                    }),
                },
                schema: {
                    jwks: {
                        fields: {
                            publicKey: "public_key",
                            privateKey: "private_key",
                            createdAt: "created_at",
                            expiresAt: "expires_at",
                        },
                    },
                },
            }),
        ],
    }) satisfies BetterAuthOptions

/** Conexões com o papel que só alcança o esquema auth. */
export const authPool = (connectionString: string) =>
    new pg.Pool({
        connectionString,
        max: 5,
        connectionTimeoutMillis: 3_000,
        statement_timeout: 4_000,
        query_timeout: 5_000,
        application_name: "aton-api-auth",
        options: "-c search_path=auth",
    })

function invalidLink() {
    return new ApiError(
        400,
        "invalid_link",
        "Este link não vale mais: venceu ou já foi usado",
    )
}

const KNOWN: Record<string, ApiError> = {
    INVALID_EMAIL_OR_PASSWORD: new ApiError(
        401,
        "invalid_credentials",
        "E-mail ou senha incorretos",
    ),
    INVALID_EMAIL: new ApiError(400, "invalid_email", "E-mail inválido"),
    USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: new ApiError(
        409,
        "email_taken",
        "Já existe uma conta com este e-mail",
    ),
    INVALID_TOKEN: invalidLink(),
    TOKEN_EXPIRED: invalidLink(),
    EMAIL_ALREADY_VERIFIED: new ApiError(
        409,
        "email_verified",
        "Este e-mail já foi confirmado",
    ),
}
const ended = () =>
    new ApiError(401, "session_ended", "A sessão acabou; entre novamente")

function translate(error: unknown): never {
    if (!(error instanceof APIError)) throw error
    const known = KNOWN[String(error.body?.code)]
    if (known) throw known
    if (error.statusCode === 401) throw ended()
    if (error.statusCode < 500)
        throw new ApiError(400, "invalid_request", error.message)
    // A biblioteca esconde a causa, que é o banco não ter respondido.
    throw new ApiError(
        503,
        "identity_unavailable",
        "Não foi possível verificar a sua conta; tente novamente",
    )
}

export function connectIdentity(options: {
    databaseUrl: string
    secret: string
    sendEmail: SendEmail
    templates: ReturnType<typeof emails>
    onIdleError: (error: Error) => void
}) {
    const pool = authPool(options.databaseUrl)
    pool.on("error", options.onIdleError)
    const { sendEmail, templates } = options
    const auth = betterAuth(
        authOptions(pool, options.secret, {
            verification: (email, token) =>
                sendEmail(templates.verification(email, token)),
            // Sem esperar: a demora do envio diria que a conta existe. Uma falha já foi
            // para o log, e a pessoa pode pedir de novo.
            async passwordReset(email, token) {
                sendEmail(templates.passwordReset(email, token)).catch(() => {})
            },
        }),
    )
    const bearerOf = (session: string) =>
        new Headers({ authorization: `Bearer ${session}` })

    /**
     * A biblioteca cria a chave no primeiro uso, e logins simultâneos criariam várias:
     * os tokens de umas seriam recusados por quem só conhece as outras. A trava vale
     * também entre instâncias.
     */
    async function createKey() {
        const client = await pool.connect()
        try {
            await client.query("SELECT pg_advisory_lock($1)", [KEY_LOCK])
            await auth.api.getJwks()
        } finally {
            // Fechar a conexão solta a trava.
            client.release(true)
        }
    }
    let key: Promise<void> | undefined
    const keyReady = () =>
        (key ??= createKey().catch((error: unknown) => {
            key = undefined
            throw error
        }))

    const accounts: Accounts = {
        async signIn(email, password) {
            const { token } = await auth.api
                .signInEmail({ body: { email, password } })
                .catch(translate)
            return token
        },
        async signUp(name, email, password) {
            const { token } = await auth.api
                .signUpEmail({ body: { name, email, password } })
                .catch(translate)
            if (!token) throw new Error("a conta foi criada sem sessão")
            // A conta já existe: uma falha no envio não pode parecer que não foi criada.
            accounts.sendVerification(token).catch(() => {})
            return token
        },
        async accessToken(session) {
            // Cada renovação é um uso. Contar no banco faz o prazo valer em qualquer
            // instância e depois de um reinício.
            const { rowCount } = await pool.query(
                `UPDATE sessions SET updated_at = now()
                WHERE token = $1 AND updated_at > now() - interval '${MAX_IDLE}'`,
                [session],
            )
            if (rowCount === 0) throw ended()
            await keyReady()
            const { token } = await auth.api
                .getToken({ headers: bearerOf(session) })
                .catch(translate)
            const { exp = 0 } = decodeJwt(token)
            return {
                access_token: token,
                expires_at: new Date(exp * 1000).toISOString(),
            }
        },
        async signOut(session) {
            await auth.api
                .signOut({ headers: bearerOf(session) })
                .catch(translate)
        },
        async sendVerification(session) {
            const headers = bearerOf(session)
            const current = await auth.api
                .getSession({ headers })
                .catch(translate)
            if (!current) throw ended()
            await auth.api
                .sendVerificationEmail({
                    headers,
                    body: { email: current.user.email },
                })
                .catch(translate)
        },
        async verifyEmail(token) {
            await auth.api.verifyEmail({ query: { token } }).catch(translate)
        },
        async requestPasswordReset(email) {
            await auth.api
                .requestPasswordReset({ body: { email } })
                .catch(translate)
        },
        async resetPassword(token, newPassword) {
            await auth.api
                .resetPassword({ body: { token, newPassword } })
                .catch(translate)
        },
    }

    const sweeper = setInterval(() => {
        Promise.all([
            pool.query(
                `DELETE FROM sessions
                WHERE expires_at < now() OR updated_at < now() - interval '${MAX_IDLE}'`,
            ),
            pool.query("DELETE FROM verifications WHERE expires_at < now()"),
            pool.query("DELETE FROM rate_limits WHERE expires_at < now()"),
        ]).catch(options.onIdleError)
    }, HOUR_S * 1000)
    sweeper.unref()

    return {
        accounts,
        limits: sharedLimits(pool, options.secret),
        keys: signingKeys(async () => {
            await keyReady()
            return (await auth.api.getJwks()) as JSONWebKeySet
        }),
        async close() {
            clearInterval(sweeper)
            await pool.end()
        },
    }
}

/**
 * Chaves públicas em memória. Uma chave desconhecida recarrega a lista, mas não a
 * cada token inventado.
 */
export function signingKeys(
    load: () => Promise<JSONWebKeySet>,
    now: () => number = Date.now,
): JWTVerifyGetKey {
    let known: JWTVerifyGetKey | undefined
    let loadedAt = 0
    const reload = async () => {
        known = createLocalJWKSet(await load())
        loadedAt = now()
        return known
    }
    return async (header, token) => {
        const keys = known ?? (await reload())
        try {
            return await keys(header, token)
        } catch (error) {
            if (
                !(error instanceof errors.JWKSNoMatchingKey) ||
                now() - loadedAt < KEYS_RELOAD_MS
            )
                throw error
            return (await reload())(header, token)
        }
    }
}
