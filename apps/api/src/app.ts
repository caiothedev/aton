import { randomUUID } from "node:crypto"
import swagger from "@fastify/swagger"
import { Ajv } from "ajv"
import addFormats from "ajv-formats"
import Fastify, { LogController, type FastifyServerOptions } from "fastify"
import { accountRoutes } from "./accounts.ts"
import { alertRoutes } from "./alerts.ts"
import type { Identity, Verify } from "./auth.ts"
import { assetRoutes } from "./assets.ts"
import { auditRoutes } from "./audit.ts"
import type { Broker } from "./broker.ts"
import type { ChangeFeed } from "./changes.ts"
import { clientAddress } from "./client.ts"
import type { Database } from "./database.ts"
import type { emails, SendEmail } from "./email.ts"
import { ApiError, handleError } from "./errors.ts"
import { healthRoutes, type SystemMonitor } from "./health.ts"
import type { Accounts } from "./identity.ts"
import { invitationRoutes } from "./invitations.ts"
import { LocalLimit, type Limits } from "./limits.ts"
import { observeRequest } from "./metrics.ts"
import { organizationRoutes } from "./organizations.ts"
import { planRoutes } from "./plans.ts"
import { siteRoutes } from "./sites.ts"
import { streamRoutes } from "./stream.ts"
import { tariffRoutes } from "./tariffs.ts"
import { telemetryRoutes } from "./telemetry.ts"

declare module "fastify" {
    interface FastifyRequest {
        identity: Identity
    }
}

/**
 * Um campo desconhecido é um erro do cliente, não algo a ignorar. No corpo, nada é
 * convertido: null viraria zero, e um preço ausente passaria a ser grátis.
 */
const validator = (coerceTypes: boolean) => {
    const ajv = new Ajv({ coerceTypes, useDefaults: true })
    addFormats.default(ajv)
    return ajv
}
const exact = validator(false)
/** Na URL tudo chega como texto. */
const fromText = validator(true)

const MINUTE_MS = 60_000
/** Tokens recusados por minuto, de um endereço. */
const REFUSED_PER_MINUTE = 300

export async function buildApp(options: {
    database: Database
    verify: Verify
    accounts: Accounts
    limits: Limits
    sendEmail: SendEmail
    templates: ReturnType<typeof emails>
    proxySecret: string
    /** Por usuário, em cada instância. */
    requestsPerMinute: number
    broker: Broker
    changes: ChangeFeed
    monitor: SystemMonitor
    logger?: FastifyServerOptions["logger"]
}) {
    const app = Fastify({
        logger: options.logger ?? false,
        genReqId: () => randomUUID(),
        logController: new LogController({ requestIdLogLabel: "request_id" }),
        bodyLimit: 64 * 1024,
    })
    app.setValidatorCompiler(({ schema, httpPart }) =>
        (httpPart === "body" ? exact : fromText).compile(schema),
    )
    app.setErrorHandler(handleError)
    app.setNotFoundHandler(() => {
        throw new ApiError(404, "not_found", "Rota inexistente")
    })
    app.addHook("onRequest", async (request, reply) => {
        reply.header("x-request-id", request.id)
    })
    app.addHook("onResponse", async (request, reply) => {
        // A duração de uma conexão em tempo real não é um tempo de resposta.
        if (reply.getHeader("content-type") === "text/event-stream") return
        observeRequest(
            request.method,
            // O modelo da rota, não a URL: IDs criariam uma série por recurso.
            request.routeOptions.url ?? "unmatched",
            reply.statusCode,
            reply.elapsedTime / 1000,
        )
    })

    await app.register(swagger, {
        openapi: {
            openapi: "3.1.0",
            info: { title: "Aton API", version: "1" },
            components: {
                securitySchemes: {
                    bearer: {
                        type: "http",
                        scheme: "bearer",
                        bearerFormat: "JWT",
                    },
                },
            },
            security: [{ bearer: [] }],
        },
    })
    app.get("/api/v1/openapi.json", { schema: { hide: true } }, () =>
        app.swagger(),
    )
    const clientIp = clientAddress(options.proxySecret)
    await app.register(accountRoutes, {
        prefix: "/api/auth",
        accounts: options.accounts,
        limits: options.limits,
        clientIp,
    })
    await app.register(
        async (v1) => {
            // Vale para toda rota registrada aqui dentro, inclusive as futuras.
            const refused = new LocalLimit(REFUSED_PER_MINUTE, MINUTE_MS)
            const requests = new LocalLimit(
                options.requestsPerMinute,
                MINUTE_MS,
            )
            v1.addHook("onRequest", async (request) => {
                const address = clientIp(request)
                refused.check(address)
                try {
                    request.identity = await options.verify(
                        request.headers.authorization,
                    )
                } catch (error) {
                    if (error instanceof ApiError && error.status === 401)
                        refused.count(address)
                    throw error
                }
                requests.check(request.identity.subject)
                requests.count(request.identity.subject)
            })
            const { database, broker, changes } = options
            const { limits, sendEmail, templates } = options
            await v1.register(organizationRoutes, { database })
            await v1.register(invitationRoutes, {
                database,
                limits,
                sendEmail,
                templates,
            })
            await v1.register(siteRoutes, { database })
            await v1.register(assetRoutes, { database, broker })
            await v1.register(tariffRoutes, { database })
            await v1.register(telemetryRoutes, { database })
            await v1.register(alertRoutes, { database })
            await v1.register(planRoutes, { database })
            await v1.register(auditRoutes, { database })
            await v1.register(streamRoutes, { database, changes })
            await v1.register(healthRoutes, { monitor: options.monitor })
        },
        { prefix: "/api/v1" },
    )
    return app
}
