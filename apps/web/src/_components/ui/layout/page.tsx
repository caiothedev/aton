import Link from "next/link"
import type { ReactNode } from "react"
import styles from "./page.module.css"

export function PageHeader(props: {
    title: string
    /** Página de onde esta faz parte. */
    back?: { href: string; text: string }
    /** Ação principal, à direita. */
    action?: ReactNode
    /** Fuso, período e origem dos dados. */
    children?: ReactNode
}) {
    const { title, back, action, children } = props
    return (
        <header className={styles.header}>
            {back && (
                <Link href={back.href} className={styles.back}>
                    {back.text}
                </Link>
            )}
            <div className={styles.top}>
                <h1>{title}</h1>
                {action}
            </div>
            {children && <div className={styles.context}>{children}</div>}
        </header>
    )
}

export const SimulatedLabel = () => (
    <span className={styles.label}>Dados simulados</span>
)

export interface Column<Row> {
    title: string
    cell: (row: Row) => ReactNode
}

/** Tabela que vira lista nas telas compactas. */
export function Table<Row>(props: {
    label: string
    columns: Column<Row>[]
    rows: Row[]
    rowKey: (row: Row) => string
}) {
    const { label, columns, rows, rowKey } = props
    // Os papéis são explícitos porque display: grid remove os implícitos.
    return (
        <table className={styles.table} role="table" aria-label={label}>
            <thead role="rowgroup">
                <tr role="row">
                    {columns.map(({ title }) => (
                        <th key={title} role="columnheader" scope="col">
                            {title}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody role="rowgroup">
                {rows.map((row) => (
                    <tr key={rowKey(row)} role="row">
                        {columns.map(({ title, cell }) => (
                            <td key={title} role="cell">
                                {cell(row)}
                            </td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    )
}

export const Skeleton = () => (
    <div role="status">
        <span className="visually-hidden">Carregando</span>
        {[1, 2, 3, 4].map((key) => (
            <div key={key} className={styles.skeleton} />
        ))}
    </div>
)
