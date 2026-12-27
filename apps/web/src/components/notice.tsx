import type { ReactNode } from "react"
import styles from "./notice.module.css"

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
            className={`${styles.notice} ${props.standalone ? styles.standalone : ""}`}
        >
            <h1>{props.title}</h1>
            <div className={styles.text}>{props.children}</div>
            {props.action}
        </Element>
    )
}
