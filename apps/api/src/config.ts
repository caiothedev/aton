export interface Config {
    port: number
    opsPort: number
    databaseUrl: string
    issuer: string
    jwksUrl: string
    audience: string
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
        issuer: required("OIDC_ISSUER"),
        // Separado do issuer porque, em containers, o endereço que o navegador usa
        // não é o mesmo que a API alcança.
        jwksUrl: required("OIDC_JWKS_URL"),
        audience: env.OIDC_AUDIENCE || "aton-api",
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
