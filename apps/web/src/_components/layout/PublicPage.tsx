import type { ReactNode } from "react"
import Footer from "./Footer"

/** Páginas abertas a todos: título, resposta principal e rodapé. */
export function PublicPage(props: {
    title: string
    /** Resposta da página em uma ou duas frases. */
    lead: ReactNode
    /** Situação ou data, acima do título. */
    context?: ReactNode
    actions?: ReactNode
    children: ReactNode
}) {
    const { title, lead, context, actions, children } = props
    return (
        <>
            <main className="mx-auto grid w-full max-w-300 gap-12 px-4 py-12 md:gap-16 md:px-6 lg:px-8 lg:py-16">
                <header className="grid justify-items-start gap-4">
                    {context && (
                        <div className="text-text-secondary">{context}</div>
                    )}
                    <h1 className="max-w-[24ch] text-main-title text-balance">
                        {title}
                    </h1>
                    <p className="max-w-[60ch] text-[16px]/6 text-text-secondary">
                        {lead}
                    </p>
                    {actions && (
                        <div className="mt-2 flex flex-wrap gap-2">
                            {actions}
                        </div>
                    )}
                </header>
                {children}
            </main>
            <Footer />
        </>
    )
}
