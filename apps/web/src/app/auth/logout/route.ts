import { NextResponse, type NextRequest } from "next/server"
import { config } from "../../../server/config.ts"
import { logoutUrl } from "../../../server/oidc.ts"
import { isSameOrigin } from "../../../server/requests.ts"
import {
    SESSION_COOKIE,
    sessionCookie,
    sessions,
} from "../../../server/session.ts"

export async function POST(request: NextRequest) {
    const { webUrl } = config()
    if (!isSameOrigin(request, webUrl))
        return new NextResponse(null, { status: 403 })
    const tokens = sessions.end(request.cookies.get(SESSION_COOKIE)?.value)
    let next = new URL("/", webUrl)
    try {
        next = await logoutUrl(tokens?.id)
    } catch (error) {
        // A sessão daqui já acabou; a do provedor vence sozinha.
        console.error("provider logout unavailable", error)
    }
    const response = NextResponse.redirect(next, 303)
    response.cookies.set(SESSION_COOKIE, "", { ...sessionCookie(), maxAge: 0 })
    return response
}
