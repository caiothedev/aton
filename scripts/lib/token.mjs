/**
 * Entra com usuário e senha pelo cliente que só existe no ambiente local. Um
 * aplicativo de verdade usa o fluxo com redirecionamento.
 * @param {{ port: string, username: string, password: string }} options
 * @returns {Promise<string>}
 */
export async function accessToken({ port, username, password }) {
    const response = await fetch(
        `http://127.0.0.1:${port}/realms/aton/protocol/openid-connect/token`,
        {
            method: "POST",
            body: new URLSearchParams({
                grant_type: "password",
                client_id: "aton-local",
                scope: "openid",
                username,
                password,
            }),
        },
    )
    const body = await response.json()
    if (!response.ok)
        throw new Error(
            `Keycloak recusou ${username}: ${body.error_description}`,
        )
    return body.access_token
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
