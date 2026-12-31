import type { NextRequest } from "next/server"
import { config } from "@/_server/config.ts"
import { apiPath, isSameOrigin } from "@/_server/requests.ts"
import { SESSION_COOKIE, sessions } from "@/_server/session.ts"
import { stopping } from "@/_server/stopping.ts"

const HEADERS_TIMEOUT_MS = 15_000

/** No formato dos erros da API. */
const failure = (status: number, code: string, message: string) =>
    Response.json(
        { error: { code, message, request_id: "" } },
        { status, headers: { "cache-control": "no-store" } },
    )

/** Repassa a requisição à API com o token da sessão, que o navegador não conhece. */
async function forward(
    request: NextRequest,
    context: { params: Promise<{ path: string[] }> },
) {
    const { apiUrl, webUrl } = config()
    if (request.method !== "GET" && !isSameOrigin(request, webUrl))
        return failure(403, "forbidden_origin", "Origem não permitida")
    const path = apiPath((await context.params).path)
    if (!path) return failure(404, "not_found", "Rota inexistente")

    const upstream = new AbortController()
    const timer = setTimeout(() => upstream.abort(), HEADERS_TIMEOUT_MS)
    try {
        const cookie = request.cookies.get(SESSION_COOKIE)?.value
        const token = await sessions.accessToken(cookie)
        if (!token) return failure(401, "unauthenticated", "Entre novamente")
        const type = request.headers.get("content-type")
        const response = await fetch(
            `${apiUrl}${path}${request.nextUrl.search}`,
            {
                method: request.method,
                headers: {
                    authorization: `Bearer ${token}`,
                    ...(type && { "content-type": type }),
                },
                body: request.body,
                duplex: "half",
                cache: "no-store",
                redirect: "manual",
                signal: AbortSignal.any([request.signal, upstream.signal]),
            } as RequestInit,
        )
        // Aceitar confirma o e-mail, e o access token atual ainda diz que não.
        if (response.ok && path === "/api/v1/invitations/accept")
            sessions.refresh(cookie)
        const headers = new Headers({
            // Comprimir seguraria os eventos do tempo real.
            "cache-control": "no-store, no-transform",
        })
        for (const name of ["content-type", "x-request-id"]) {
            const value = response.headers.get(name)
            if (value) headers.set(name, value)
        }
        // O tempo real não termina sozinho e seguraria o encerramento do servidor. O
        // navegador reconecta.
        if (headers.get("content-type")?.startsWith("text/event-stream")) {
            // Quem termina de conectar depois do aviso não o ouviria mais.
            if (stopping.aborted) upstream.abort()
            stopping.addEventListener("abort", () => upstream.abort(), {
                once: true,
                signal: request.signal,
            })
        }
        return new Response(response.body, { status: response.status, headers })
    } catch (error) {
        if (!request.signal.aborted) console.error("api unreachable", error)
        return failure(
            503,
            "unavailable",
            "Serviço indisponível; tente novamente",
        )
    } finally {
        clearTimeout(timer)
    }
}

export {
    forward as DELETE,
    forward as GET,
    forward as PATCH,
    forward as POST,
    forward as PUT,
}
