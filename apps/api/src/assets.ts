import { createHash, randomBytes } from "node:crypto"
import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import {
    databaseCode,
    MANAGERS,
    page,
    requireRole,
    requireSite,
} from "./access.ts"
import type { Broker } from "./broker.ts"
import { checkConfiguration } from "./configuration.ts"
import type { Database, Query } from "./database.ts"
import { ApiError, notFound } from "./errors.ts"
import * as schemas from "./schemas.ts"
import type { Asset } from "./schemas.ts"

interface Path {
    organization_id: string
    site_id: string
    asset_id: string
}

const ASSET = `SELECT a.organization_id, a.site_id, a.id, a.type, a.name,
        a.stale_after_seconds, a.configuration, a.created_at,
        json_build_object(
            'status', CASE
                WHEN c.asset_id IS NULL THEN 'none'
                WHEN c.revoked_at IS NULL THEN 'active'
                ELSE 'revoked'
            END,
            'changed_at', coalesce(c.revoked_at, c.changed_at)
        ) AS credential
    FROM assets a
    LEFT JOIN device_credentials c ON (c.organization_id, c.site_id, c.asset_id)
        = (a.organization_id, a.site_id, a.id)
    WHERE a.organization_id = $1 AND a.site_id = $2`

const keys = (path: Path) => [path.organization_id, path.site_id, path.asset_id]
const usernameOf = (path: Path) => keys(path).join("/")

async function findAsset(query: Query, path: Path) {
    const [asset] = await query<Asset>(`${ASSET} AND a.id = $3`, keys(path))
    if (!asset) throw notFound("Equipamento")
    return asset
}

/** O EMQX confere sha256(senha + salt). A senha não é guardada. */
function newCredential() {
    const password = randomBytes(24).toString("base64url")
    const salt = randomBytes(16).toString("hex")
    const hash = createHash("sha256")
        .update(password + salt)
        .digest("hex")
    return { password, salt, hash }
}

export const assetRoutes: FastifyPluginAsyncTypebox<{
    database: Database
    broker: Broker
}> = async (app, { database, broker }) => {
    const assets = "/organizations/:organization_id/sites/:site_id/assets"

    app.get(
        assets,
        {
            schema: {
                summary: "Equipamentos de uma instalação",
                params: schemas.SitePath,
                querystring: schemas.IdentifierPage,
                response: { 200: schemas.AssetList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: { limit, after } }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireSite(query, params)
                return page(
                    await query<Asset>(
                        `${ASSET} AND a.id > $3 ORDER BY a.id LIMIT $4`,
                        [
                            params.organization_id,
                            params.site_id,
                            after ?? "",
                            limit + 1,
                        ],
                    ),
                    limit,
                    (asset) => asset.id,
                )
            }),
    )

    app.post(
        assets,
        {
            schema: {
                summary: "Cadastra um equipamento, ainda sem credencial",
                params: schemas.SitePath,
                body: schemas.NewAsset,
                response: { 201: schemas.Asset, ...schemas.failures },
            },
        },
        async ({ id, identity, params, body }, reply) => {
            const configuration = body.configuration ?? {}
            checkConfiguration(body.type, configuration)
            const path = { ...params, asset_id: body.id }
            const created = await database.asUser(
                { id, identity },
                async (query) => {
                    await requireSite(query, params, MANAGERS)
                    try {
                        await query(
                            `INSERT INTO assets (organization_id, site_id, id, type, name,
                                stale_after_seconds, configuration)
                            VALUES ($1, $2, $3, $4, $5, coalesce($6, 300), $7)`,
                            [
                                ...keys(path),
                                body.type,
                                body.name,
                                body.stale_after_seconds ?? null,
                                configuration,
                            ],
                        )
                    } catch (error) {
                        if (databaseCode(error) !== "23505") throw error
                        throw new ApiError(
                            409,
                            "asset_exists",
                            `O equipamento ${body.id} já existe`,
                        )
                    }
                    return findAsset(query, path)
                },
            )
            return reply.status(201).send(created)
        },
    )

    app.get(
        `${assets}/:asset_id`,
        {
            schema: {
                summary: "Um equipamento",
                params: schemas.AssetPath,
                response: { 200: schemas.Asset, ...schemas.failures },
            },
        },
        ({ id, identity, params }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id)
                return findAsset(query, params)
            }),
    )

    app.patch(
        `${assets}/:asset_id`,
        {
            schema: {
                summary: "Altera um equipamento",
                description:
                    "`configuration` substitui a anterior por inteiro. O tipo não muda.",
                params: schemas.AssetPath,
                body: schemas.AssetChanges,
                response: { 200: schemas.Asset, ...schemas.failures },
            },
        },
        ({ id, identity, params, body }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, MANAGERS)
                const { type } = await findAsset(query, params)
                if (body.configuration)
                    checkConfiguration(type, body.configuration)
                await query(
                    `UPDATE assets SET name = coalesce($4, name),
                        stale_after_seconds = coalesce($5, stale_after_seconds),
                        configuration = coalesce($6, configuration)
                    WHERE organization_id = $1 AND site_id = $2 AND id = $3`,
                    [
                        ...keys(params),
                        body.name ?? null,
                        body.stale_after_seconds ?? null,
                        body.configuration ?? null,
                    ],
                )
                return findAsset(query, params)
            }),
    )

    app.put(
        `${assets}/:asset_id/credential`,
        {
            schema: {
                summary: "Emite uma credencial MQTT, invalidando a anterior",
                params: schemas.AssetPath,
                response: {
                    200: schemas.IssuedCredential,
                    ...schemas.failures,
                },
            },
        },
        async ({ id, identity, params }) => {
            const { password, salt, hash } = newCredential()
            await database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, MANAGERS)
                await findAsset(query, params)
                // Sem "excluded": a API não tem permissão de ler o hash.
                await query(
                    `INSERT INTO device_credentials
                        (organization_id, site_id, asset_id, password_hash, salt)
                    VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (organization_id, site_id, asset_id) DO UPDATE
                    SET password_hash = $4, salt = $5, changed_at = now(), revoked_at = NULL`,
                    [...keys(params), hash, salt],
                )
            })
            // Depois de gravar, para que a conexão derrubada não volte com a antiga.
            const username = usernameOf(params)
            const disconnected = await broker.disconnect(username)
            return { username, password, disconnected }
        },
    )

    app.delete(
        `${assets}/:asset_id/credential`,
        {
            schema: {
                summary: "Revoga a credencial MQTT; repetir é seguro",
                params: schemas.AssetPath,
                response: {
                    200: schemas.RevokedCredential,
                    ...schemas.failures,
                },
            },
        },
        async ({ id, identity, params }) => {
            await database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, MANAGERS)
                const revoked = await query(
                    `UPDATE device_credentials SET revoked_at = coalesce(revoked_at, now())
                    WHERE organization_id = $1 AND site_id = $2 AND asset_id = $3
                    RETURNING asset_id`,
                    keys(params),
                )
                if (revoked.length === 0) throw notFound("Credencial")
            })
            return { disconnected: await broker.disconnect(usernameOf(params)) }
        },
    )
}
