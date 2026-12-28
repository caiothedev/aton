import type { ReactNode } from "react"

/** Páginas de entrada, sem a navegação. */
export function AuthPage(props: {
    title: string
    children: ReactNode
    footer: ReactNode
}) {
    return (
        <main className="mx-auto grid min-h-[calc(100dvh-var(--header-height))] w-full max-w-100 content-center gap-6 p-4">
            <h1>{props.title}</h1>
            {props.children}
            <p className="text-text-secondary">{props.footer}</p>
        </main>
    )
}
