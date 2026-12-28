import { NextResponse, type NextRequest } from "next/server"
import { config } from "@/_server/config.ts"
import { signOut } from "@/_server/identity.ts"
import { isSameOrigin } from "@/_server/requests.ts"
import { SESSION_COOKIE, sessionCookie, sessions } from "@/_server/session.ts"

export async function POST(request: NextRequest) {
    const { webUrl } = config()
    if (!isSameOrigin(request, webUrl))
        return new NextResponse(null, { status: 403 })
    const tokens = sessions.end(request.cookies.get(SESSION_COOKIE)?.value)
    if (tokens)
        try {
            await signOut(tokens.session)
        } catch (error) {
            // A sessão daqui já acabou; a da API vence sozinha.
            console.error("sign out unavailable", error)
        }
    const response = NextResponse.redirect(new URL("/auth/login", webUrl), 303)
    response.cookies.set(SESSION_COOKIE, "", { ...sessionCookie(), maxAge: 0 })
    return response
}
