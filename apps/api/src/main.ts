import { buildApp } from "./app.ts"
import { tokenVerifier } from "./auth.ts"
import { emqxBroker } from "./broker.ts"
import { changeFeed } from "./changes.ts"
import { loadConfig } from "./config.ts"
import { connect } from "./database.ts"
import { databaseCheck, httpCheck, systemMonitor } from "./health.ts"
import { AUDIENCE, connectIdentity, ISSUER } from "./identity.ts"
import { operationsServer } from "./metrics.ts"

const config = loadConfig(process.env)
const database = connect(config.databaseUrl, (error) =>
    app.log.warn({ err: error }, "idle database connection lost"),
)
const changes = changeFeed(config.databaseUrl, (error) =>
    app.log.warn({ err: error }, "change feed interrupted"),
)
const identity = connectIdentity({
    ...config.auth,
    onIdleError: (error) =>
        app.log.warn({ err: error }, "auth database unavailable"),
})
const app = await buildApp({
    database,
    accounts: identity.accounts,
    changes,
    verify: tokenVerifier({
        issuer: ISSUER,
        audience: AUDIENCE,
        keys: identity.keys,
    }),
    broker: emqxBroker(config.broker),
    monitor: systemMonitor({
        timescaledb: databaseCheck(database.ping),
        emqx: httpCheck(`${config.broker.url}/status`),
        "telemetry-ingestion": httpCheck(`${config.services.ingestion}/readyz`),
        redpanda: httpCheck(`${config.services.redpanda}/v1/status/ready`),
        "telemetry-processor": httpCheck(`${config.services.processor}/readyz`),
        "alert-monitor": httpCheck(`${config.services.alertMonitor}/readyz`),
        "outbox-relay": httpCheck(`${config.services.outboxRelay}/readyz`),
        "energy-planner": httpCheck(`${config.services.energyPlanner}/readyz`),
    }),
    // Mesmo formato dos serviços em Go.
    logger: {
        level: config.logLevel,
        base: { service: "api", environment: config.environment },
        timestamp: () => `,"time":"${new Date().toISOString()}"`,
        formatters: { level: (label) => ({ level: label.toUpperCase() }) },
    },
})
const operations = operationsServer(database.ping, (error) =>
    app.log.warn({ err: error }, "readiness check failed"),
)

for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, async () => {
        app.log.info("shutting down")
        // Termina as requisições em andamento antes de fechar o banco. Clientes que
        // não leem ou só mantêm a conexão aberta não podem segurar o encerramento.
        setTimeout(() => app.server.closeAllConnections(), 8_000).unref()
        await app.close()
        operations.close()
        await changes.close()
        await identity.close()
        await database.close()
    })

operations.listen(config.opsPort, "0.0.0.0")
changes.start()
await app.listen({ port: config.port, host: "0.0.0.0" })
