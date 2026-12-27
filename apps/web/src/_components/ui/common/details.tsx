import type { ReactNode } from "react"
import styles from "@/_components/ui/layout/page.module.css"

/** Pares de rótulo e valor. */
export const Details = (props: { items: [string, ReactNode][] }) => (
    <dl className={styles.details}>
        {props.items.map(([label, value]) => (
            <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
            </div>
        ))}
    </dl>
)
