import type { FastifyError, FastifyReply, FastifyRequest } from "fastify"

/** Erro esperado, cuja mensagem pode ir para o cliente. */
export class ApiError extends Error {
    readonly status: number
    readonly code: string
    /** Em segundos, para o cliente saber quando tentar de novo. */
    readonly retryAfter: number | undefined

    constructor(
        status: number,
        code: string,
        message: string,
        retryAfter?: number,
    ) {
        super(message)
        this.status = status
        this.code = code
        this.retryAfter = retryAfter
    }
}

export const notFound = (what: string) =>
    new ApiError(404, "not_found", `${what}: não existe ou você não tem acesso`)

export const forbidden = () =>
    new ApiError(403, "forbidden", "Seu papel não permite esta operação")

const unavailable = () =>
    new ApiError(503, "unavailable", "Serviço indisponível; tente novamente")

/** O banco não respondeu dentro do limite do cliente. */
export const isUnresponsive = ({ message }: { message: string }) =>
    message === "Query read timeout"

/** Banco inacessível: rede, reinício ou tempo esgotado. */
const isOutage = ({ code = "", message }: { code?: string; message: string }) =>
    isUnresponsive({ message }) ||
    /^(08|57014|57P|ECONN|ETIMEDOUT|EAI_AGAIN|ENOTFOUND)/.test(code) ||
    /timeout exceeded when trying to connect|connection terminated/i.test(
        message,
    )

/**
 * Valores que passam pelo esquema e o PostgreSQL não representa: o caractere nulo, o
 * ano zero, um fuso fora do limite ou um UUID com prefixo. Os outros erros de dados
 * (classe 22), como divisão por zero, seriam defeitos da API.
 */
const UNSUPPORTED_VALUE = ["22007", "22008", "22009", "22021", "22P02", "22P05"]

function toApiError(error: FastifyError): ApiError | undefined {
    if (error instanceof ApiError) return error
    if (error.validation)
        return new ApiError(400, "invalid_request", error.message)
    // As políticas do banco recusaram a escrita.
    if (error.code === "42501") return forbidden()
    if (error.code === "AT001")
        return new ApiError(
            409,
            "last_owner",
            "A organização precisa de ao menos um proprietário",
        )
    if (UNSUPPORTED_VALUE.includes(error.code))
        return new ApiError(
            400,
            "invalid_value",
            "Um dos valores enviados não é aceito, como uma data fora do limite ou um caractere nulo",
        )
    if (isOutage(error)) return unavailable()
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500)
        return new ApiError(error.statusCode, "invalid_request", error.message)
    return undefined
}

export function handleError(
    error: FastifyError,
    request: FastifyRequest,
    reply: FastifyReply,
) {
    const known = toApiError(error)
    if (!known || known.status >= 500)
        request.log.error({ err: error }, "request failed")
    const { status, code, message } = known ?? {
        status: 500,
        code: "internal",
        message: "Erro interno",
    }
    if (status === 401) reply.header("www-authenticate", "Bearer")
    if (known?.retryAfter) reply.header("retry-after", known.retryAfter)
    return reply
        .status(status)
        .send({ error: { code, message, request_id: request.id } })
}
