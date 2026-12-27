export interface Config {
    /** Endereço público do dashboard, o único que recebe o retorno do login. */
    webUrl: URL
    apiUrl: string
    /** O emissor que vem nos tokens e que o navegador alcança. */
    issuer: URL
    /** Por onde este servidor alcança o emissor; em containers, é outro endereço. */
    issuerInternal: URL
    clientId: string
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
    const missing: string[] = []
    const required = (name: string) => {
        const value = env[name]
        if (!value) missing.push(name)
        return value ?? "http://missing"
    }
    const issuer = required("OIDC_ISSUER")
    const config = {
        webUrl: new URL(required("WEB_URL")),
        apiUrl: required("API_URL"),
        issuer: new URL(issuer),
        issuerInternal: new URL(env.OIDC_ISSUER_INTERNAL || issuer),
        clientId: env.OIDC_CLIENT_ID || "aton-web",
    }
    if (missing.length > 0)
        throw new Error(`variáveis obrigatórias: ${missing.join(", ")}`)
    return config
}

let loaded: Config | undefined
/** Só na primeira requisição: o build não tem estas variáveis. */
export const config = () => (loaded ??= loadConfig(process.env))
