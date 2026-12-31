export interface Config {
    port: number
    opsPort: number
    databaseUrl: string
    auth: { databaseUrl: string; secret: string }
    /** Endereço público do dashboard, para os links dos e-mails. */
    webUrl: string
    /** Sem chave, os e-mails vão para o log. Só no ambiente local. */
    email: { apiKey: string; from: string; url: string | undefined }
    /** Prova que é o dashboard quem informa o endereço do usuário. */
    proxySecret: string
    /** Libera /metrics. */
    metricsToken: string
    requestsPerMinute: number
    /** Arquivos do HTTPS. Sem eles, a API só atende em HTTP. */
    tls: { port: number; certFile: string; keyFile: string } | undefined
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
    const environment = env.ENVIRONMENT || "local"
    const config: Config = {
        port: Number(env.PORT || 8080),
        opsPort: Number(env.OPS_PORT || 9090),
        databaseUrl: required("DATABASE_URL"),
        auth: {
            // Outro papel do banco: as demais rotas não alcançam as senhas.
            databaseUrl: required("AUTH_DATABASE_URL"),
            secret: required("AUTH_SECRET"),
        },
        webUrl: required("WEB_URL"),
        email: {
            apiKey:
                environment === "local"
                    ? (env.RESEND_API_KEY ?? "")
                    : required("RESEND_API_KEY"),
            from: env.RESEND_API_KEY ? required("EMAIL_FROM") : "",
            url: env.RESEND_API_URL || undefined,
        },
        proxySecret: required("API_PROXY_SECRET"),
        metricsToken: required("METRICS_PASSWORD"),
        requestsPerMinute: Number(env.API_REQUESTS_PER_MINUTE || 1_200),
        tls: env.TLS_CERT_FILE
            ? {
                  port: Number(env.TLS_PORT || 8443),
                  certFile: env.TLS_CERT_FILE,
                  keyFile: required("TLS_KEY_FILE"),
              }
            : undefined,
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
        environment,
    }
    if (missing.length > 0)
        throw new Error(`variáveis obrigatórias: ${missing.join(", ")}`)
    return config
}
