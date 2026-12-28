/**
 * Entra com uma conta de demonstração e devolve um access token.
 * @param {{ port: string, username: string, password: string }} options `port` é a da API
 * @returns {Promise<string>}
 */
export async function accessToken({ port, username, password }) {
    /** @param {string} path @param {RequestInit} init */
    const post = async (path, init) => {
        const response = await fetch(
            `http://127.0.0.1:${port}/api/auth/${path}`,
            { method: "POST", ...init },
        )
        const body = await response.json()
        if (!response.ok)
            throw new Error(`API recusou ${username}: ${body.error?.message}`)
        return body
    }
    const { session_token } = await post("sign-in", {
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: `${username}@example.com`, password }),
    })
    const { access_token } = await post("token", {
        headers: { authorization: `Bearer ${session_token}` },
    })
    return access_token
}

/**
 * Reaproveita o token enquanto ele vale, que são 5 minutos.
 * @param {Parameters<typeof accessToken>[0]} options
 */
export function tokenSource(options) {
    /** @type {Promise<string> | undefined} */
    let token
    let renewAt = 0
    return () => {
        if (!token || Date.now() > renewAt) {
            renewAt = Date.now() + 4 * 60_000
            token = accessToken(options)
            // Uma falha não fica guardada: a próxima chamada tenta de novo.
            token.catch(() => (token = undefined))
        }
        return token
    }
}
