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
import { ApiError } from "./errors.ts"

/**
 * Identifica quem emitiu o token e, com o `sub`, a pessoa. É um nome, e não um
 * endereço, para mudar de domínio não separar ninguém das suas organizações.
 */
export const ISSUER = "aton"
export const AUDIENCE = "aton-api"

const HOUR_S = 3_600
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
}

const times = { createdAt: "created_at", updatedAt: "updated_at" }

/** Separado para os testes compararem com a migração. */
export const authOptions = (database: pg.Pool, secret: string) =>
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
        },
        // O mesmo prazo da sessão do dashboard, sem prorrogação.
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
    onIdleError: (error: Error) => void
}) {
    const pool = authPool(options.databaseUrl)
    pool.on("error", options.onIdleError)
    const auth = betterAuth(authOptions(pool, options.secret))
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
            return token
        },
        async accessToken(session) {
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
    }

    const sweeper = setInterval(() => {
        pool.query("DELETE FROM sessions WHERE expires_at < now()").catch(
            options.onIdleError,
        )
    }, HOUR_S * 1000)
    sweeper.unref()

    return {
        accounts,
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
