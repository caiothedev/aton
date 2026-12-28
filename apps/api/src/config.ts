export interface Config {
    port: number
    opsPort: number
    databaseUrl: string
    auth: { databaseUrl: string; secret: string }
    broker: { url: string; key: string; secret: string }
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
        logLevel: env.LOG_LEVEL || "info",
        environment: env.ENVIRONMENT || "local",
    }
    if (missing.length > 0)
        throw new Error(`variáveis obrigatórias: ${missing.join(", ")}`)
    return config
}
