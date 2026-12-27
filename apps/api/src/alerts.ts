import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import { cursorOf, instant, page, requireRole } from "./access.ts"
import type { Database, Query } from "./database.ts"
import { notFound } from "./errors.ts"
import * as schemas from "./schemas.ts"
import type { Alert } from "./schemas.ts"

export const ALERT = `SELECT id, site_id, asset_id, rule, severity, status, details,
        opened_at, acknowledged_at, acknowledged_by, resolved_at,
        ${cursorOf("opened_at", "id")} AS cursor
    FROM alerts WHERE organization_id = $1`

async function findAlert(query: Query, organization: string, id: string) {
    const [alert] = await query<Alert>(`${ALERT} AND id = $2`, [
        organization,
        id,
    ])
    if (!alert) throw notFound("Alerta")
    return alert
}

export const alertRoutes: FastifyPluginAsyncTypebox<{
    database: Database
}> = async (app, { database }) => {
    app.get(
        "/organizations/:organization_id/alerts",
        {
            schema: {
                summary: "Alertas, do mais novo ao mais antigo",
                description:
                    "Um alerta é resolvido sozinho quando a condição deixa de ocorrer. Os que ainda pedem atenção de alguém são os de `acknowledged=false`, mesmo já resolvidos.",
                params: schemas.OrganizationPath,
                querystring: schemas.AlertSearch,
                response: { 200: schemas.AlertList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: search }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id)
                const [time = null, last = null] =
                    search.after?.split("_") ?? []
                return page(
                    await query<Alert & { cursor: string }>(
                        `${ALERT}
                            AND ($2::text IS NULL OR status = $2)
                            AND ($3::text IS NULL OR severity = $3)
                            AND ($4::boolean IS NULL OR (acknowledged_at IS NOT NULL) = $4)
                            AND ($5::text IS NULL OR site_id = $5)
                            AND ($6::text IS NULL OR asset_id = $6)
                            AND ($7::bigint IS NULL OR (opened_at, id) < (${instant("$7")}, $8::uuid))
                        ORDER BY opened_at DESC, id DESC LIMIT $9`,
                        [
                            params.organization_id,
                            search.status ?? null,
                            search.severity ?? null,
                            search.acknowledged ?? null,
                            search.site_id ?? null,
                            search.asset_id ?? null,
                            time,
                            last,
                            search.limit + 1,
                        ],
                    ),
                    search.limit,
                    (alert) => alert.cursor,
                )
            }),
    )

    app.get(
        "/organizations/:organization_id/alerts/:alert_id",
        {
            schema: {
                summary: "Um alerta",
                params: schemas.AlertPath,
                response: { 200: schemas.Alert, ...schemas.failures },
            },
        },
        ({ id, identity, params }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id)
                return findAlert(query, params.organization_id, params.alert_id)
            }),
    )

    app.put(
        "/organizations/:organization_id/alerts/:alert_id/acknowledgement",
        {
            schema: {
                summary: "Reconhece um alerta; vale o primeiro reconhecimento",
                params: schemas.AlertPath,
                response: { 200: schemas.Alert, ...schemas.failures },
            },
        },
        ({ id, identity, params }) =>
            database.asUser({ id, identity }, async (query) => {
                const { organization_id, alert_id } = params
                await requireRole(query, organization_id, [
                    "owner",
                    "admin",
                    "operator",
                ])
                await query(
                    `UPDATE alerts SET acknowledged_at = now(), acknowledged_by = current_user_id()
                    WHERE organization_id = $1 AND id = $2 AND acknowledged_at IS NULL`,
                    [organization_id, alert_id],
                )
                return findAlert(query, organization_id, alert_id)
            }),
    )
}
