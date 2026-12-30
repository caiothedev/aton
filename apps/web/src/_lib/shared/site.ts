import type { Metadata } from "next"

/** Quem responde pelo Aton. O mesmo endereço dos metadados do site. */
export const CONTACT_URL = "https://caiothedev.com"

/** Páginas abertas a quem não tem conta; vão para o sitemap. */
export const PUBLIC_PATHS = [
    "/",
    "/about",
    "/mcp",
    "/download",
    "/help",
    "/terms",
    "/privacy",
] as const

/**
 * Metadados de uma página pública. O Next.js substitui `openGraph` e `alternates`
 * inteiros, então sem isto cada página apontaria para a inicial.
 */
export function pageMetadata(page: {
    path: (typeof PUBLIC_PATHS)[number]
    title: string
    description: string
}): Metadata {
    const { path, title, description } = page
    const shared = { title: `${title} | Aton`, description }
    return {
        title,
        description,
        alternates: { canonical: path },
        openGraph: {
            ...shared,
            type: "website",
            locale: "pt_BR",
            siteName: "Aton",
            url: path,
            images: "/opengraph-image",
        },
        twitter: {
            ...shared,
            card: "summary_large_image",
            creator: "@caiothedev",
            images: "/opengraph-image",
        },
    }
}
