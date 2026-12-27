import * as oauth from "oauth4webapi"
import { config } from "./config.ts"
import { SessionEnded, type Tokens } from "./sessions.ts"

const TIMEOUT_MS = 5_000

const options = () => ({
    signal: AbortSignal.timeout(TIMEOUT_MS),
    // Só o ambiente local usa um provedor sem TLS.
    [oauth.allowInsecureRequests]: config().issuer.protocol === "http:",
})
const client = (): oauth.Client => ({ client_id: config().clientId })
const redirectUri = () => new URL("/auth/callback", config().webUrl).href

let server: Promise<oauth.AuthorizationServer> | undefined
function discover() {
    server ??= oauth
        .discoveryRequest(config().issuerInternal, options())
        .then((response) =>
            oauth.processDiscoveryResponse(config().issuer, response),
        )
    // Uma falha não fica guardada: a próxima chamada tenta de novo.
    server.catch(() => (server = undefined))
    return server
}

function endpoint(url: string | undefined) {
    if (!url)
        throw new Error("o provedor de identidade não informou o endereço")
    return new URL(url)
}

/** O que o navegador guarda entre a ida ao provedor e a volta. */
export interface LoginAttempt {
    verifier: string
    nonce: string
    returnTo: string
}

export async function startLogin(returnTo: string) {
    const provider = await discover()
    const state = oauth.generateRandomState()
    const attempt: LoginAttempt = {
        verifier: oauth.generateRandomCodeVerifier(),
        nonce: oauth.generateRandomNonce(),
        returnTo,
    }
    const url = endpoint(provider.authorization_endpoint)
    url.search = new URLSearchParams({
        client_id: config().clientId,
        redirect_uri: redirectUri(),
        response_type: "code",
        scope: "openid profile email",
        state,
        nonce: attempt.nonce,
        code_challenge: await oauth.calculatePKCECodeChallenge(
            attempt.verifier,
        ),
        code_challenge_method: "S256",
    }).toString()
    return { url, state, attempt }
}

export async function finishLogin(
    query: URLSearchParams,
    state: string,
    attempt: LoginAttempt,
): Promise<Tokens> {
    const provider = await discover()
    const response = await oauth.authorizationCodeGrantRequest(
        provider,
        client(),
        oauth.None(),
        oauth.validateAuthResponse(provider, client(), query, state),
        redirectUri(),
        attempt.verifier,
        options(),
    )
    return tokensOf(
        await oauth.processAuthorizationCodeResponse(
            provider,
            client(),
            response,
            { expectedNonce: attempt.nonce, requireIdToken: true },
        ),
    )
}

export async function renew(refresh: string): Promise<Tokens> {
    const provider = await discover()
    try {
        return tokensOf(
            await oauth.processRefreshTokenResponse(
                provider,
                client(),
                await oauth.refreshTokenGrantRequest(
                    provider,
                    client(),
                    oauth.None(),
                    refresh,
                    options(),
                ),
            ),
        )
    } catch (error) {
        if (
            error instanceof oauth.ResponseBodyError &&
            error.error === "invalid_grant"
        )
            throw new SessionEnded()
        throw error
    }
}

/** Endereço que encerra também a sessão no provedor. */
export async function logoutUrl(idToken: string | undefined): Promise<URL> {
    const url = endpoint((await discover()).end_session_endpoint)
    url.search = new URLSearchParams({
        client_id: config().clientId,
        post_logout_redirect_uri: new URL("/", config().webUrl).href,
        ...(idToken && { id_token_hint: idToken }),
    }).toString()
    return url
}

const tokensOf = (response: oauth.TokenEndpointResponse): Tokens => ({
    access: response.access_token,
    refresh: response.refresh_token,
    id: response.id_token,
    expiresAt: Date.now() + (response.expires_in ?? 60) * 1000,
})
