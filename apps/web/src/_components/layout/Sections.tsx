import type { ReactNode } from "react"

export interface Section {
    id: string
    title: string
    body: ReactNode
}

/** Texto longo em seções, com um índice que acompanha a rolagem na largura ampla. */
export function Sections({ items }: { items: Section[] }) {
    return (
        <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-16">
            <nav
                aria-label="Nesta página"
                className="lg:sticky lg:top-[calc(var(--header-height)+32px)] lg:self-start"
            >
                <ul className="grid border-l border-border">
                    {items.map(({ id, title }) => (
                        <li key={id}>
                            <a
                                href={`#${id}`}
                                className="flex min-h-9 items-center rounded-r-control px-3 py-1 text-text-secondary no-underline transition-[background] duration-(--duration-fast) hover:bg-surface hover:text-ink pointer-coarse:min-h-11"
                            >
                                {title}
                            </a>
                        </li>
                    ))}
                </ul>
            </nav>
            <div className="grid min-w-0 gap-12">
                {items.map(({ id, title, body }) => (
                    <section
                        key={id}
                        id={id}
                        aria-labelledby={`${id}-title`}
                        className="grid max-w-[70ch] scroll-mt-8 content-start gap-3"
                    >
                        <h2 id={`${id}-title`}>{title}</h2>
                        {body}
                    </section>
                ))}
            </div>
        </div>
    )
}

/** Parágrafos e listas de um documento. */
export const Prose = ({ children }: { children: ReactNode }) => (
    <div className="grid gap-3 text-[16px]/6 text-text-secondary [&_li]:pl-1 [&_strong]:font-medium [&_strong]:text-ink [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-2 [&_ul]:pl-5">
        {children}
    </div>
)
