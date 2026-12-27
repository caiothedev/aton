import type { Query } from "./database.ts"
import { forbidden, notFound } from "./errors.ts"
import type { Role } from "./schemas.ts"

export const databaseCode = (error: unknown) =>
    (error as { code?: string }).code

/** Recebe uma linha além do limite para saber se há outra página. */
export function page<Row>(
    rows: Row[],
    limit: number,
    cursor: (row: Row) => string,
) {
    const items = rows.slice(0, limit)
    const last = items.at(-1)
    return { items, next: rows.length > limit && last ? cursor(last) : null }
}

export const MANAGERS: Role[] = ["owner", "admin"]

/**
 * Papel do usuário na organização. Quem não é membro recebe 404, como se ela não
 * existisse. As políticas do banco repetem a verificação.
 */
export async function requireRole(
    query: Query,
    organization: string,
    allowed?: Role[],
): Promise<Role> {
    const [row] = await query<{ role: Role | null }>(
        "SELECT current_role_in($1) AS role",
        [organization],
    )
    if (!row?.role) throw notFound("Organização")
    if (allowed && !allowed.includes(row.role)) throw forbidden()
    return row.role
}

/** Confere o papel e que a instalação existe na organização. */
export async function requireSite(
    query: Query,
    path: { organization_id: string; site_id: string },
    allowed?: Role[],
): Promise<void> {
    await requireRole(query, path.organization_id, allowed)
    const found = await query(
        "SELECT 1 FROM sites WHERE organization_id = $1 AND id = $2",
        [path.organization_id, path.site_id],
    )
    if (found.length === 0) throw notFound("Instalação")
}

/**
 * Cursor para listas por data. Tem microssegundos, que a data em JavaScript perderia,
 * e o ID, porque a data pode se repetir. `instant` faz o caminho de volta.
 */
export const cursorOf = (time: string, id: string) =>
    `(extract(epoch FROM ${time}) * 1000000)::bigint || '_' || ${id}`
export const instant = (microseconds: string) =>
    `(timestamptz 'epoch' + ${microseconds}::bigint * interval '1 microsecond')`
