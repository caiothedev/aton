import { createHash, randomBytes } from "node:crypto"
import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import { Type } from "typebox"
import { databaseCode, MANAGERS, page, requireRole } from "./access.ts"
import type { Database } from "./database.ts"
import type { emails, SendEmail } from "./email.ts"
import { ApiError, notFound } from "./errors.ts"
import type { Limits } from "./limits.ts"
import * as schemas from "./schemas.ts"
import type { Invitation, InvitationPreview } from "./schemas.ts"

const VALID_DAYS = 7
const HOUR_S = 3_600
/** Por organização. Um convite manda um e-mail a quem não o pediu. */
const PER_HOUR = 30

const ROLE_NAMES = {
    owner: "Proprietário",
    admin: "Administrador",
    operator: "Operador",
    viewer: "Leitor",
}

const COLUMNS = `i.id, i.organization_id, i.email, i.role, i.created_at, i.expires_at,
    i.expires_at <= now() AS expired`

const hashOf = (token: string) => createHash("sha256").update(token).digest()

const invalid = () =>
    new ApiError(
        404,
        "invitation_not_found",
        "Este convite não existe mais: foi aceito, cancelado ou venceu",
    )

export const invitationRoutes: FastifyPluginAsyncTypebox<{
    database: Database
    limits: Limits
    sendEmail: SendEmail
    templates: ReturnType<typeof emails>
}> = async (app, { database, limits, sendEmail, templates }) => {
    app.get(
        "/organizations/:organization_id/invitations",
        {
            schema: {
                summary: "Convites ainda não aceitos, inclusive os vencidos",
                params: schemas.OrganizationPath,
                querystring: schemas.InvitationPage,
                response: { 200: schemas.InvitationList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: { limit, after } }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, MANAGERS)
                return page(
                    await query<Invitation>(
                        `SELECT ${COLUMNS} FROM invitations i
                        WHERE i.organization_id = $1 AND ($2::uuid IS NULL OR i.id > $2)
                        ORDER BY i.id LIMIT $3`,
                        [params.organization_id, after ?? null, limit + 1],
                    ),
                    limit,
                    (invitation) => invitation.id,
                )
            }),
    )

    app.post(
        "/organizations/:organization_id/invitations",
        {
            schema: {
                summary: "Convida alguém por e-mail",
                description:
                    "Convidar de novo o mesmo e-mail envia outro link, e o anterior deixa de valer.",
                params: schemas.OrganizationPath,
                body: schemas.NewInvitation,
                response: { 201: schemas.Invitation, ...schemas.failures },
            },
        },
        async ({ id, identity, params, body }, reply) => {
            if (!identity.email_verified) throw unverified()
            const organization = params.organization_id
            const email = body.email.toLowerCase()
            // O papel é conferido antes: quem não administra não gasta o limite.
            await database.asUser({ id, identity }, (query) =>
                requireRole(query, organization, MANAGERS),
            )
            await limits.take(`invite:${organization}`, PER_HOUR, HOUR_S)
            const token = randomBytes(32).toString("base64url")
            const created = await database.asUser(
                { id, identity },
                async (query) => {
                    const member = await query(
                        `SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id
                        WHERE m.organization_id = $1 AND lower(u.email) = $2`,
                        [organization, email],
                    )
                    if (member.length > 0)
                        throw new ApiError(
                            409,
                            "already_member",
                            `${email} já participa da organização`,
                        )
                    const [invitation] = await query<Invitation>(
                        `INSERT INTO invitations AS i
                            (organization_id, email, role, token_hash, invited_by, expires_at)
                        VALUES ($1, $2, $3, $4, current_user_id(), now() + make_interval(days => $5))
                        ON CONFLICT (organization_id, email) DO UPDATE SET
                            -- excluded.token_hash exigiria permissão para ler a coluna.
                            role = excluded.role, token_hash = $4,
                            invited_by = excluded.invited_by, created_at = now(),
                            expires_at = excluded.expires_at
                        RETURNING ${COLUMNS}`,
                        [
                            organization,
                            email,
                            body.role,
                            hashOf(token),
                            VALID_DAYS,
                        ],
                    )
                    const [names] = await query<{ name: string }>(
                        "SELECT name FROM organizations WHERE id = $1",
                        [organization],
                    )
                    return {
                        invitation: invitation!,
                        name: names?.name ?? organization,
                    }
                },
            )
            // Depois de gravar: um link que chega antes do convite não funcionaria. Se o
            // envio falhar, o convite aparece na lista e pode ser enviado de novo.
            await sendEmail(
                templates.invitation(email, token, {
                    organization: created.name,
                    inviter: identity.name ?? identity.email ?? "Alguém",
                    role: ROLE_NAMES[body.role],
                }),
            )
            return reply.status(201).send(created.invitation)
        },
    )

    app.delete(
        "/organizations/:organization_id/invitations/:invitation_id",
        {
            schema: {
                summary: "Cancela um convite",
                params: schemas.InvitationPath,
                response: { 204: Type.Null(), ...schemas.failures },
            },
        },
        async ({ id, identity, params }, reply) => {
            await database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, MANAGERS)
                const removed = await query(
                    "DELETE FROM invitations WHERE organization_id = $1 AND id = $2 RETURNING id",
                    [params.organization_id, params.invitation_id],
                )
                if (removed.length === 0) throw notFound("Convite")
            })
            return reply.status(204).send(null)
        },
    )

    // O token vai no corpo, e não no endereço, que aparece em logs.
    app.post(
        "/invitations/preview",
        {
            schema: {
                summary: "Mostra o convite de um token",
                body: schemas.InvitationToken,
                response: {
                    200: schemas.InvitationPreview,
                    ...schemas.failures,
                },
            },
        },
        ({ id, identity, body }) =>
            database.asUser({ id, identity }, async (query) => {
                const [found] = await query<InvitationPreview>(
                    "SELECT * FROM find_invitation($1)",
                    [hashOf(body.token)],
                )
                if (!found) throw invalid()
                return found
            }),
    )

    app.post(
        "/invitations/accept",
        {
            schema: {
                summary: "Aceita um convite enviado ao e-mail do usuário",
                body: schemas.InvitationToken,
                response: {
                    200: schemas.AcceptedInvitation,
                    ...schemas.failures,
                },
            },
        },
        ({ id, identity, body }) =>
            database.asUser({ id, identity }, async (query) => {
                try {
                    const [accepted] = await query<{ organization_id: string }>(
                        "SELECT accept_invitation($1) AS organization_id",
                        [hashOf(body.token)],
                    )
                    return accepted!
                } catch (error) {
                    if (databaseCode(error) === "AT002") throw invalid()
                    if (databaseCode(error) === "AT003")
                        throw new ApiError(
                            403,
                            "invitation_for_another_email",
                            "Este convite foi enviado a outro e-mail; entre com a conta dele",
                        )
                    throw error
                }
            }),
    )
}

export const unverified = () =>
    new ApiError(
        403,
        "email_unverified",
        "Confirme o seu e-mail antes; o link está na mensagem que enviamos",
    )
