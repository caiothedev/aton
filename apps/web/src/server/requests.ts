/** Só aceita voltar para uma página do próprio dashboard. */
export function safeReturnTo(value: string | null, webUrl: URL): string {
    try {
        const url = new URL(value ?? "/", webUrl)
        if (url.origin === webUrl.origin && !url.pathname.startsWith("/auth/"))
            // Um caminho com duas barras viraria outro site no redirecionamento.
            return url.pathname.replace(/^\/+/, "/") + url.search
    } catch {
        // Tratado abaixo.
    }
    return "/"
}

/**
 * O navegador manda Origin em todo envio. Exigir o nosso impede que outro site use a
 * sessão da pessoa.
 */
export const isSameOrigin = (request: Request, webUrl: URL) =>
    request.headers.get("origin") === webUrl.origin

const SEGMENT = /^[\w.:-]+$/

/** Caminho na API, ou undefined se um trecho pudesse apontar para fora dela. */
export function apiPath(segments: string[]): string | undefined {
    const valid = segments.every(
        (part) => SEGMENT.test(part) && part !== "." && part !== "..",
    )
    return valid ? `/api/v1/${segments.join("/")}` : undefined
}
