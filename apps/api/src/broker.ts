export interface Broker {
    /**
     * Derruba a conexão de um equipamento. Devolve false quando não foi possível
     * confirmar; a credencial antiga já não serve para reconectar.
     */
    disconnect(username: string): Promise<boolean>
}

export function emqxBroker({
    url,
    key,
    secret,
}: {
    url: string
    key: string
    secret: string
}): Broker {
    const authorization = `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`
    return {
        async disconnect(username) {
            try {
                // O broker usa o usuário como client ID.
                const response = await fetch(
                    `${url}/api/v5/clients/${encodeURIComponent(username)}`,
                    {
                        method: "DELETE",
                        headers: { authorization },
                        signal: AbortSignal.timeout(3_000),
                    },
                )
                return response.ok || response.status === 404
            } catch {
                return false
            }
        },
    }
}
