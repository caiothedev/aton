import { errors, jwtVerify, type JWTVerifyGetKey } from "jose"
import { ApiError } from "./errors.ts"

/** Quem o access token diz que está fazendo a requisição. */
export interface Identity {
    issuer: string
    subject: string
    email: string | null
    email_verified: boolean
    name: string | null
    /** Quando o token vence, em milissegundos. */
    expires_at: number
}

export type Verify = (authorization: string | undefined) => Promise<Identity>

const INVALID_TOKEN = [
    errors.JWTClaimValidationFailed,
    errors.JWTExpired,
    errors.JWTInvalid,
    errors.JWSInvalid,
    errors.JWSSignatureVerificationFailed,
    errors.JOSEAlgNotAllowed,
    errors.JOSENotSupported,
    errors.JWKSNoMatchingKey,
]

const text = (value: unknown) => (typeof value === "string" ? value : null)

/** Valida o access token. A audiência impede aceitar um token de outro sistema. */
export function tokenVerifier(options: {
    issuer: string
    audience: string
    keys: JWTVerifyGetKey
}): Verify {
    return async (authorization) => {
        const token = /^Bearer ([^\s]+)$/i.exec(authorization ?? "")?.[1]
        if (!token)
            throw new ApiError(401, "unauthenticated", "Envie um access token")
        try {
            const { payload } = await jwtVerify(token, options.keys, {
                issuer: options.issuer,
                audience: options.audience,
                algorithms: ["RS256"],
                requiredClaims: ["sub", "exp"],
            })
            return {
                issuer: options.issuer,
                subject: payload.sub ?? "",
                email: text(payload.email),
                email_verified: payload.email_verified === true,
                name: text(payload.name),
                expires_at: (payload.exp ?? 0) * 1000,
            }
        } catch (error) {
            if (INVALID_TOKEN.some((type) => error instanceof type))
                throw new ApiError(
                    401,
                    "invalid_token",
                    "Access token inválido ou vencido",
                )
            // As chaves não puderam ser lidas do banco; o token pode ser bom.
            throw new ApiError(
                503,
                "identity_unavailable",
                "Não foi possível verificar o access token; tente novamente",
            )
        }
    }
}
