export interface Step {
    name: string
    text: string
}

/** Etapas numeradas, lado a lado a partir da largura média. */
export function Steps(props: { id: string; title: string; items: Step[] }) {
    const { id, title, items } = props
    return (
        <section aria-labelledby={id} className="grid gap-4">
            <h2 id={id}>{title}</h2>
            <ol className="m-0 grid list-none gap-6 p-0 md:grid-cols-3">
                {items.map(({ name, text }, index) => (
                    <li
                        key={name}
                        className="grid content-start gap-1 border-t border-ink pt-3"
                    >
                        <h3>
                            {index + 1}. {name}
                        </h3>
                        <p className="max-w-[48ch] text-text-secondary">
                            {text}
                        </p>
                    </li>
                ))}
            </ol>
        </section>
    )
}
