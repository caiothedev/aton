export interface Config {
    port: number
    opsPort: number
    databaseUrl: string
    auth: { databaseUrl: string; secret: string }
    broker: { url: string; key: string; secret: string }
    /** Só para a Saúde do sistema; a API não depende deles. */
    services: {
        ingestion: string
        processor: string
        alertMonitor: string
        outboxRelay: string
        energyPlanner: string
        redpanda: string
    }
    logLevel: string
    environment: string
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
    const missing: string[] = []
    const required = (name: string) => {
        const value = env[name]
        if (!value) missing.push(name)
        return value ?? ""
    }
    const config = {
        port: Number(env.PORT || 8080),
        opsPort: Number(env.OPS_PORT || 9090),
        databaseUrl: required("DATABASE_URL"),
        auth: {
            // Outro papel do banco: as demais rotas não alcançam as senhas.
            databaseUrl: required("AUTH_DATABASE_URL"),
            secret: required("AUTH_SECRET"),
        },
        broker: {
            url: required("EMQX_API_URL"),
            key: required("EMQX_API_KEY"),
            secret: required("EMQX_API_SECRET"),
        },
        services: {
            ingestion: required("INGESTION_URL"),
            processor: required("PROCESSOR_URL"),
            alertMonitor: required("ALERT_MONITOR_URL"),
            outboxRelay: required("OUTBOX_RELAY_URL"),
            energyPlanner: required("ENERGY_PLANNER_URL"),
            redpanda: required("REDPANDA_ADMIN_URL"),
        },
        logLevel: env.LOG_LEVEL || "info",
        environment: env.ENVIRONMENT || "local",
    }
    if (missing.length > 0)
        throw new Error(`variáveis obrigatórias: ${missing.join(", ")}`)
    return config
}
