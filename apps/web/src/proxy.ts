import { randomBytes } from "node:crypto"
import { NextResponse, type NextRequest } from "next/server"
import { config as settings } from "./_server/config.ts"

/** Diz às páginas em que endereço estão, para voltarem a ele depois do login. */
export const PATH_HEADER = "x-aton-path"

export function proxy(request: NextRequest) {
    const nonce = randomBytes(16).toString("base64")
    const development = process.env.NODE_ENV === "development"
    const policy = [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "object-src 'none'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
        // Sair passa pelo provedor de identidade.
        `form-action 'self' ${settings().issuer.origin}`,
    ].join("; ")
    const headers = new Headers(request.headers)
    // O Next.js lê o nonce daqui e o aplica aos próprios scripts.
    headers.set("content-security-policy", policy)
    headers.set(PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search)

    const response = NextResponse.next({ request: { headers } })
    response.headers.set("content-security-policy", policy)
    response.headers.set("referrer-policy", "same-origin")
    response.headers.set("x-content-type-options", "nosniff")

    return response
}

export const config = {
    matcher: ["/((?!api/|_next/static|healthz).*)"],
}
