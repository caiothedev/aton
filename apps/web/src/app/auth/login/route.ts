import { NextResponse, type NextRequest } from "next/server"
import { config } from "../../../server/config.ts"
import { startLogin } from "../../../server/oidc.ts"
import { safeReturnTo } from "../../../server/requests.ts"
import { loginCookie, loginCookieOptions } from "../../../server/session.ts"

export async function GET(request: NextRequest) {
    const { webUrl } = config()
    // Os cookies precisam nascer no endereço para o qual o provedor devolve.
    if (request.headers.get("host") !== webUrl.host)
        return NextResponse.redirect(
            new URL(`/auth/login${request.nextUrl.search}`, webUrl),
        )
    const returnTo = safeReturnTo(
        request.nextUrl.searchParams.get("return_to"),
        webUrl,
    )
    try {
        const { url, state, attempt } = await startLogin(returnTo)
        const response = NextResponse.redirect(url)
        response.cookies.set(
            loginCookie(state),
            JSON.stringify(attempt),
            loginCookieOptions(),
        )
        response.headers.set("cache-control", "no-store")
        return response
    } catch (error) {
        console.error("login could not start", error)
        return NextResponse.redirect(
            new URL("/auth/error?reason=unavailable", webUrl),
        )
    }
}
