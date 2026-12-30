import type { LucideIcon } from "lucide-react"

export interface IconItem {
    name: string
    text: string
    icon: LucideIcon
    /** Só para fontes de energia. */
    color?: string
}

/** Lista com ícone, nome e descrição, das páginas de apresentação. */
export function IconList(props: { title: string; items: IconItem[] }) {
    return (
        <section className="grid content-start gap-3">
            <h2>{props.title}</h2>
            <ul className="border-t border-border">
                {props.items.map(({ name, text, icon: Icon, color }) => (
                    <li
                        key={name}
                        className="flex gap-3 border-b border-border py-3"
                    >
                        <Icon
                            size={20}
                            strokeWidth={1.5}
                            color={color}
                            className="flex-none"
                            aria-hidden
                        />
                        <div>
                            <h3>{name}</h3>
                            <p className="text-text-secondary">{text}</p>
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    )
}
