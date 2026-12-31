import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import { Type } from "typebox"
import { databaseCode, MANAGERS, page, requireRole } from "./access.ts"
import type { Database, Query } from "./database.ts"
import { ApiError, forbidden, notFound } from "./errors.ts"
import { unverified } from "./invitations.ts"
import * as schemas from "./schemas.ts"
import type { Me, Member, Organization } from "./schemas.ts"

const ORGANIZATION =
    "SELECT id, name, current_role_in(id) AS role, created_at FROM organizations"
const MEMBER = `SELECT m.user_id, u.name, u.email, m.role, m.created_at
    FROM memberships m JOIN users u ON u.id = m.user_id
    WHERE m.organization_id = $1`

async function findOrganization(query: Query, id: string) {
    const [found] = await query<Organization>(`${ORGANIZATION} WHERE id = $1`, [
        id,
    ])
    if (!found) throw notFound("Organização")
    return found
}

export const organizationRoutes: FastifyPluginAsyncTypebox<{
    database: Database
}> = async (app, { database }) => {
    app.get(
        "/me",
        {
            schema: {
                summary: "Usuário autenticado",
                response: { 200: schemas.Me, ...schemas.failures },
            },
        },
        ({ id, identity }) =>
            database.asUser({ id, identity }, async (query) => {
                const [me] = await query<Omit<Me, "email_verified">>(
                    "SELECT id, name, email FROM users WHERE id = current_user_id()",
                )
                if (!me) throw notFound("Usuário")
                return { ...me, email_verified: identity.email_verified }
            }),
    )

    app.get(
        "/organizations",
        {
            schema: {
                summary: "Organizações de que o usuário participa",
                querystring: schemas.IdentifierPage,
                response: {
                    200: schemas.OrganizationList,
                    ...schemas.failures,
                },
            },
        },
        ({ id, identity, query: { limit, after } }) =>
            database.asUser({ id, identity }, async (query) =>
                page(
                    await query<Organization>(
                        `${ORGANIZATION} WHERE id > $1 ORDER BY id LIMIT $2`,
                        [after ?? "", limit + 1],
                    ),
                    limit,
                    ({ id }) => id,
                ),
            ),
    )

    app.post(
        "/organizations",
        {
            schema: {
                summary: "Cria uma organização; quem cria é o proprietário",
                body: schemas.NewOrganization,
                response: { 201: schemas.Organization, ...schemas.failures },
            },
        },
        async ({ id, identity, body }, reply) => {
            if (!identity.email_verified) throw unverified()
            const created = await database.asUser(
                { id, identity },
                async (query) => {
                    try {
                        await query("SELECT create_organization($1, $2)", [
                            body.id,
                            body.name,
                        ])
                    } catch (error) {
                        if (databaseCode(error) !== "23505") throw error
                        throw new ApiError(
                            409,
                            "organization_exists",
                            `O identificador ${body.id} já está em uso`,
                        )
                    }
                    return findOrganization(query, body.id)
                },
            )
            return reply.status(201).send(created)
        },
    )

    app.get(
        "/organizations/:organization_id",
        {
            schema: {
                summary: "Uma organização",
                params: schemas.OrganizationPath,
                response: { 200: schemas.Organization, ...schemas.failures },
            },
        },
        ({ id, identity, params }) =>
            database.asUser({ id, identity }, (query) =>
                findOrganization(query, params.organization_id),
            ),
    )

    app.patch(
        "/organizations/:organization_id",
        {
            schema: {
                summary: "Altera uma organização",
                params: schemas.OrganizationPath,
                body: schemas.OrganizationChanges,
                response: { 200: schemas.Organization, ...schemas.failures },
            },
        },
        ({ id, identity, params, body }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, MANAGERS)
                await query(
                    "UPDATE organizations SET name = $2 WHERE id = $1",
                    [params.organization_id, body.name],
                )
                return findOrganization(query, params.organization_id)
            }),
    )

    app.get(
        "/organizations/:organization_id/members",
        {
            schema: {
                summary: "Membros de uma organização",
                params: schemas.OrganizationPath,
                querystring: schemas.MemberPage,
                response: { 200: schemas.MemberList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: { limit, after } }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id)
                return page(
                    await query<Member>(
                        `${MEMBER} AND ($2::uuid IS NULL OR m.user_id > $2)
                        ORDER BY m.user_id LIMIT $3`,
                        [params.organization_id, after ?? null, limit + 1],
                    ),
                    limit,
                    (member) => member.user_id,
                )
            }),
    )

    app.put(
        "/organizations/:organization_id/members/:user_id",
        {
            schema: {
                summary: "Inclui um usuário pelo ID ou troca o papel dele",
                description:
                    "O usuário precisa ter entrado ao menos uma vez e informar o próprio ID, disponível em /me.",
                params: schemas.MemberPath,
                body: schemas.MemberRole,
                response: { 200: schemas.Member, ...schemas.failures },
            },
        },
        ({ id, identity, params, body }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, MANAGERS)
                try {
                    await query(
                        `INSERT INTO memberships (organization_id, user_id, role)
                        VALUES ($1, $2, $3)
                        ON CONFLICT (organization_id, user_id)
                        DO UPDATE SET role = excluded.role`,
                        [params.organization_id, params.user_id, body.role],
                    )
                } catch (error) {
                    if (databaseCode(error) === "23503")
                        throw notFound("Usuário")
                    throw error
                }
                const [member] = await query<Member>(
                    `${MEMBER} AND m.user_id = $2`,
                    [params.organization_id, params.user_id],
                )
                // Só some daqui quem perdeu o próprio acesso no meio do caminho.
                if (!member) throw notFound("Membro")
                return member
            }),
    )

    app.delete(
        "/organizations/:organization_id/members/:user_id",
        {
            schema: {
                summary: "Remove um membro; qualquer um pode sair",
                params: schemas.MemberPath,
                response: { 204: Type.Null(), ...schemas.failures },
            },
        },
        async ({ id, identity, params }, reply) => {
            await database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id)
                const target = [params.organization_id, params.user_id]
                const existing = await query(
                    "SELECT 1 FROM memberships WHERE organization_id = $1 AND user_id = $2",
                    target,
                )
                if (existing.length === 0) throw notFound("Membro")
                const removed = await query(
                    "DELETE FROM memberships WHERE organization_id = $1 AND user_id = $2 RETURNING user_id",
                    target,
                )
                // Visível, mas a política não deixa este papel remover.
                if (removed.length === 0) throw forbidden()
            })
            return reply.status(204).send(null)
        },
    )
}
