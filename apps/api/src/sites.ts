import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import { databaseCode, MANAGERS, page, requireRole } from "./access.ts"
import type { Database, Query } from "./database.ts"
import { ApiError, notFound } from "./errors.ts"
import * as schemas from "./schemas.ts"
import type { Site } from "./schemas.ts"

const SITE = "SELECT organization_id, id, name, timezone, created_at FROM sites"

async function findSite(query: Query, organization: string, id: string) {
    const [site] = await query<Site>(
        `${SITE} WHERE organization_id = $1 AND id = $2`,
        [organization, id],
    )
    if (!site) throw notFound("Instalação")
    return site
}

/** O fuso precisa valer no banco, que agrega, e no JavaScript, que apresenta. */
async function requireTimezone(query: Query, name: string) {
    const known = await query(
        "SELECT 1 FROM pg_timezone_names WHERE name = $1",
        [name],
    )
    try {
        new Intl.DateTimeFormat("pt-BR", { timeZone: name })
        if (known.length > 0) return
    } catch {
        // Tratado abaixo, junto com o que o banco não conhece.
    }
    throw new ApiError(
        400,
        "invalid_timezone",
        `Fuso desconhecido: ${name}. Use um nome IANA, como America/Sao_Paulo`,
    )
}

export const siteRoutes: FastifyPluginAsyncTypebox<{
    database: Database
}> = async (app, { database }) => {
    app.get(
        "/organizations/:organization_id/sites",
        {
            schema: {
                summary: "Instalações de uma organização",
                params: schemas.OrganizationPath,
                querystring: schemas.IdentifierPage,
                response: { 200: schemas.SiteList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: { limit, after } }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id)
                return page(
                    await query<Site>(
                        `${SITE} WHERE organization_id = $1 AND id > $2
                        ORDER BY id LIMIT $3`,
                        [params.organization_id, after ?? "", limit + 1],
                    ),
                    limit,
                    (site) => site.id,
                )
            }),
    )

    app.post(
        "/organizations/:organization_id/sites",
        {
            schema: {
                summary: "Cria uma instalação",
                params: schemas.OrganizationPath,
                body: schemas.NewSite,
                response: { 201: schemas.Site, ...schemas.failures },
            },
        },
        async ({ id, identity, params, body }, reply) => {
            const created = await database.asUser(
                { id, identity },
                async (query) => {
                    await requireRole(query, params.organization_id, MANAGERS)
                    await requireTimezone(query, body.timezone)
                    try {
                        await query(
                            `INSERT INTO sites (organization_id, id, name, timezone)
                            VALUES ($1, $2, $3, $4)`,
                            [
                                params.organization_id,
                                body.id,
                                body.name,
                                body.timezone,
                            ],
                        )
                    } catch (error) {
                        if (databaseCode(error) !== "23505") throw error
                        throw new ApiError(
                            409,
                            "site_exists",
                            `A instalação ${body.id} já existe`,
                        )
                    }
                    return findSite(query, params.organization_id, body.id)
                },
            )
            return reply.status(201).send(created)
        },
    )

    app.get(
        "/organizations/:organization_id/sites/:site_id",
        {
            schema: {
                summary: "Uma instalação",
                params: schemas.SitePath,
                response: { 200: schemas.Site, ...schemas.failures },
            },
        },
        ({ id, identity, params }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id)
                return findSite(query, params.organization_id, params.site_id)
            }),
    )

    app.patch(
        "/organizations/:organization_id/sites/:site_id",
        {
            schema: {
                summary: "Altera uma instalação",
                params: schemas.SitePath,
                body: schemas.SiteChanges,
                response: { 200: schemas.Site, ...schemas.failures },
            },
        },
        ({ id, identity, params, body }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, MANAGERS)
                if (body.timezone) await requireTimezone(query, body.timezone)
                await query(
                    `UPDATE sites SET name = coalesce($3, name), timezone = coalesce($4, timezone)
                    WHERE organization_id = $1 AND id = $2`,
                    [
                        params.organization_id,
                        params.site_id,
                        body.name ?? null,
                        body.timezone ?? null,
                    ],
                )
                return findSite(query, params.organization_id, params.site_id)
            }),
    )
}
