import Link from "next/link"
import { LinkContent } from "@/_components/ui/common/busy.tsx"
import styles from "./energy.module.css"

/** Opções que trocam o endereço; a atual fica marcada. */
export function Filters(props: {
    label: string
    options: { text: string; href: string; current: boolean }[]
}) {
    return (
        <div role="group" aria-label={props.label} className={styles.kinds}>
            {props.options.map(({ text, href, current }) => (
                <Link
                    key={text}
                    href={href}
                    className={styles.option}
                    aria-current={current ? "true" : undefined}
                >
                    <LinkContent>{text}</LinkContent>
                </Link>
            ))}
        </div>
    )
}
