import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import { MANAGERS, page, requireRole } from "./access.ts"
import type { Database } from "./database.ts"
import * as schemas from "./schemas.ts"
import type { AuditEvent } from "./schemas.ts"

export const auditRoutes: FastifyPluginAsyncTypebox<{
    database: Database
}> = async (app, { database }) => {
    app.get(
        "/organizations/:organization_id/audit-events",
        {
            schema: {
                summary: "Histórico de alterações, do mais novo ao mais antigo",
                params: schemas.OrganizationPath,
                querystring: schemas.AuditPage,
                response: { 200: schemas.AuditList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: { limit, after } }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, MANAGERS)
                return page(
                    // Gravados por gatilhos no banco, na transação de cada mudança.
                    await query<AuditEvent>(
                        `SELECT id::text, occurred_at, user_id, request_id, action, target, changes
                        FROM audit_events
                        WHERE organization_id = $1 AND ($2::bigint IS NULL OR id < $2)
                        ORDER BY audit_events.id DESC LIMIT $3`,
                        [params.organization_id, after ?? null, limit + 1],
                    ),
                    limit,
                    (event) => event.id,
                )
            }),
    )
}
