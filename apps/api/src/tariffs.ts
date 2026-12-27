import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import { Type } from "typebox"
import { MANAGERS, page, requireSite } from "./access.ts"
import type { Database } from "./database.ts"
import { ApiError, notFound } from "./errors.ts"
import * as schemas from "./schemas.ts"
import type { Tariff, TariffPeriod } from "./schemas.ts"

/** Horários no formato HH:MM se comparam como texto. */
export function checkPeriods(periods: TariffPeriod[]): void {
    const invalid = (message: string) =>
        new ApiError(400, "invalid_periods", message)
    for (const { name, start_time, end_time } of periods)
        if (start_time >= end_time)
            throw invalid(
                `${name}: o fim deve ser depois do início; divida em dois o que passa da meia-noite`,
            )
    for (const [index, a] of periods.entries())
        for (const b of periods.slice(index + 1))
            if (
                a.start_time < b.end_time &&
                b.start_time < a.end_time &&
                a.days.some((day) => b.days.includes(day))
            )
                throw invalid(`${a.name} e ${b.name} se sobrepõem`)
}

const TARIFF = `SELECT valid_from::text, name, currency,
        import_price_per_kwh::float8, export_price_per_kwh::float8, periods, created_at
    FROM tariffs WHERE organization_id = $1 AND site_id = $2`

export const tariffRoutes: FastifyPluginAsyncTypebox<{
    database: Database
}> = async (app, { database }) => {
    const tariffs = "/organizations/:organization_id/sites/:site_id/tariffs"

    app.get(
        tariffs,
        {
            schema: {
                summary:
                    "Tarifas de uma instalação, da mais antiga à mais nova",
                params: schemas.SitePath,
                querystring: schemas.TariffPage,
                response: { 200: schemas.TariffList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: { limit, after } }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireSite(query, params)
                return page(
                    await query<Tariff>(
                        `${TARIFF} AND ($3::date IS NULL OR valid_from > $3)
                        ORDER BY tariffs.valid_from LIMIT $4`,
                        [
                            params.organization_id,
                            params.site_id,
                            after ?? null,
                            limit + 1,
                        ],
                    ),
                    limit,
                    (tariff) => tariff.valid_from,
                )
            }),
    )

    app.put(
        `${tariffs}/:valid_from`,
        {
            schema: {
                summary: "Grava a tarifa que vale a partir de uma data",
                description:
                    "Vale até a data da próxima tarifa, no fuso da instalação.",
                params: schemas.TariffPath,
                body: schemas.NewTariff,
                response: { 200: schemas.Tariff, ...schemas.failures },
            },
        },
        ({ id, identity, params, body }) => {
            checkPeriods(body.periods)
            return database.asUser({ id, identity }, async (query) => {
                await requireSite(query, params, MANAGERS)
                const site = [params.organization_id, params.site_id]
                await query(
                    `INSERT INTO tariffs (organization_id, site_id, valid_from, name, currency,
                        import_price_per_kwh, export_price_per_kwh, periods)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    ON CONFLICT (organization_id, site_id, valid_from) DO UPDATE
                    SET name = $4, currency = $5, import_price_per_kwh = $6,
                        export_price_per_kwh = $7, periods = $8`,
                    [
                        ...site,
                        params.valid_from,
                        body.name,
                        body.currency,
                        body.import_price_per_kwh,
                        body.export_price_per_kwh,
                        // O driver converteria um array em array do PostgreSQL.
                        JSON.stringify(body.periods),
                    ],
                )
                const [saved] = await query<Tariff>(
                    `${TARIFF} AND valid_from = $3`,
                    [...site, params.valid_from],
                )
                if (!saved) throw notFound("Tarifa")
                return saved
            })
        },
    )

    app.delete(
        `${tariffs}/:valid_from`,
        {
            schema: {
                summary: "Remove uma tarifa",
                params: schemas.TariffPath,
                response: { 204: Type.Null(), ...schemas.failures },
            },
        },
        async ({ id, identity, params }, reply) => {
            await database.asUser({ id, identity }, async (query) => {
                await requireSite(query, params, MANAGERS)
                const removed = await query(
                    `DELETE FROM tariffs
                    WHERE organization_id = $1 AND site_id = $2 AND valid_from = $3
                    RETURNING valid_from`,
                    [params.organization_id, params.site_id, params.valid_from],
                )
                if (removed.length === 0) throw notFound("Tarifa")
            })
            return reply.status(204).send(null)
        },
    )
}
