import { NextResponse, type NextRequest } from "next/server"
import { config } from "../../../server/config.ts"
import { finishLogin, type LoginAttempt } from "../../../server/oidc.ts"
import { safeReturnTo } from "../../../server/requests.ts"
import {
    loginCookie,
    loginCookieOptions,
    SESSION_COOKIE,
    sessionCookie,
    sessions,
} from "../../../server/session.ts"

export async function GET(request: NextRequest) {
    const { webUrl } = config()
    const query = request.nextUrl.searchParams
    const state = query.get("state") ?? ""
    const saved = request.cookies.get(loginCookie(state))?.value
    // Vencida, já usada ou iniciada em outro navegador.
    if (!saved)
        return NextResponse.redirect(
            new URL("/auth/error?reason=expired", webUrl),
        )
    let response: NextResponse
    try {
        const attempt = JSON.parse(saved) as LoginAttempt
        const tokens = await finishLogin(query, state, attempt)
        // Quem já tinha uma sessão neste navegador fica só com a nova.
        sessions.end(request.cookies.get(SESSION_COOKIE)?.value)
        response = NextResponse.redirect(
            new URL(safeReturnTo(attempt.returnTo, webUrl), webUrl),
        )
        response.cookies.set(
            SESSION_COOKIE,
            sessions.create(tokens),
            sessionCookie(),
        )
    } catch (error) {
        console.error("login failed", error)
        response = NextResponse.redirect(
            new URL("/auth/error?reason=failed", webUrl),
        )
    }
    response.cookies.set(loginCookie(state), "", {
        ...loginCookieOptions(),
        maxAge: 0,
    })
    response.headers.set("cache-control", "no-store")
    return response
}
