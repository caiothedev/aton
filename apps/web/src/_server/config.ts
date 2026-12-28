export interface Config {
    /** Endereço público do dashboard, o único em que se entra. */
    webUrl: URL
    apiUrl: string
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
    const missing: string[] = []
    const required = (name: string) => {
        const value = env[name]
        if (!value) missing.push(name)
        return value ?? "http://missing"
    }
    const config = {
        webUrl: new URL(required("WEB_URL")),
        apiUrl: required("API_URL"),
    }
    if (missing.length > 0)
        throw new Error(`variáveis obrigatórias: ${missing.join(", ")}`)
    return config
}

let loaded: Config | undefined
/** Só na primeira requisição: o build não tem estas variáveis. */
export const config = () => (loaded ??= loadConfig(process.env))
