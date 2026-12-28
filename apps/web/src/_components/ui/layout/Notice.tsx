import type { ReactNode } from "react"

/** Estado vazio, erro ou falta de acesso: o que houve e o que fazer. */
export function Notice(props: {
    title: string
    children: ReactNode
    action?: ReactNode
    /** Ocupa a tela, quando não há navegação em volta. */
    standalone?: boolean
}) {
    const Element = props.standalone ? "main" : "section"
    return (
        <Element
            className={`grid max-w-[70ch] justify-items-start gap-4 ${props.standalone ? "mx-auto min-h-[calc(100dvh-var(--header-height))] content-center p-4" : "py-8"}`}
        >
            <h1>{props.title}</h1>
            <div className="text-text-secondary">{props.children}</div>
            {props.action}
        </Element>
    )
}
