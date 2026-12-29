import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import { cursorOf, instant, page, requireRole, requireSite } from "./access.ts"
import type { Database, Query } from "./database.ts"
import { ApiError, notFound } from "./errors.ts"
import * as schemas from "./schemas.ts"
import type { Plan, PlanningCheck, PlanSummary, Role } from "./schemas.ts"

/** O prazo acaba sem que ninguém mude a coluna. */
const STATUS = `CASE WHEN status IN ('proposed', 'approved') AND ends_at <= now()
        THEN 'expired' ELSE status END`

const SUMMARY = `id, created_at, starts_at, ends_at, ${STATUS} AS status, model_version,
        currency, costs, decided_at, decided_by`

const OPERATORS: Role[] = ["owner", "admin", "operator"]

interface PlanPath {
    organization_id: string
    site_id: string
    plan_id: string
}

async function findPlan(query: Query, path: PlanPath): Promise<Plan> {
    const [plan] = await query<Plan>(
        `SELECT ${SUMMARY}, inputs, forecasts, intervals FROM energy_plans
        WHERE organization_id = $1 AND site_id = $2 AND id = $3`,
        [path.organization_id, path.site_id, path.plan_id],
    )
    if (!plan) throw notFound("Plano")
    return plan
}

/** Grava a decisão se o plano ainda estiver em um dos estados que a aceitam. */
async function decide(
    query: Query,
    path: PlanPath,
    status: "approved" | "cancelled",
    from: PlanSummary["status"][],
): Promise<Plan> {
    const changed = await query(
        `UPDATE energy_plans
        SET status = $4, decided_at = now(), decided_by = current_user_id()
        WHERE organization_id = $1 AND site_id = $2 AND id = $3
            AND status = ANY($5) AND ends_at > now()
        RETURNING id`,
        [path.organization_id, path.site_id, path.plan_id, status, from],
    )
    const plan = await findPlan(query, path)
    // Repetir a mesma decisão não é um erro; vale a primeira.
    if (changed.length === 0 && plan.status !== status)
        throw new ApiError(
            409,
            "plan_closed",
            plan.status === "expired"
                ? "Este plano expirou. Veja o mais novo."
                : plan.status === "cancelled"
                  ? "Este plano já foi cancelado."
                  : "Este plano já foi aprovado.",
        )
    return plan
}

export const planRoutes: FastifyPluginAsyncTypebox<{
    database: Database
}> = async (app, { database }) => {
    const site = "/organizations/:organization_id/sites/:site_id"
    const plans = `${site}/energy-plans`

    app.get(
        `${site}/planning`,
        {
            schema: {
                summary: "O que falta para planejar uma instalação",
                description:
                    "Sem `problems`, a última verificação gerou um plano. Os planos são recomendações simuladas.",
                params: schemas.SitePath,
                response: { 200: schemas.PlanningCheck, ...schemas.failures },
            },
        },
        ({ id, identity, params }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireSite(query, params)
                const [check] = await query<PlanningCheck>(
                    `SELECT checked_at, problems FROM planning_checks
                    WHERE organization_id = $1 AND site_id = $2`,
                    [params.organization_id, params.site_id],
                )
                return check ?? { checked_at: null, problems: [] }
            }),
    )

    app.get(
        plans,
        {
            schema: {
                summary:
                    "Planos de uma instalação, do mais novo ao mais antigo",
                description:
                    "Quem não recebe uma decisão é apagado depois de 30 dias.",
                params: schemas.SitePath,
                querystring: schemas.PlanSearch,
                response: { 200: schemas.PlanList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: search }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireSite(query, params)
                const [time = null, last = null] =
                    search.after?.split("_") ?? []
                return page(
                    await query<PlanSummary & { cursor: string }>(
                        `SELECT ${SUMMARY}, ${cursorOf("created_at", "id")} AS cursor
                        FROM energy_plans
                        WHERE organization_id = $1 AND site_id = $2
                            AND ($3::text IS NULL OR ${STATUS} = $3)
                            AND ($4::boolean IS NULL OR (decided_at IS NOT NULL) = $4)
                            AND ($5::bigint IS NULL OR (created_at, id) < (${instant("$5")}, $6::uuid))
                        ORDER BY energy_plans.created_at DESC, energy_plans.id DESC LIMIT $7`,
                        [
                            params.organization_id,
                            params.site_id,
                            search.status ?? null,
                            search.decided ?? null,
                            time,
                            last,
                            search.limit + 1,
                        ],
                    ),
                    search.limit,
                    (plan) => plan.cursor,
                )
            }),
    )

    app.get(
        `${plans}/:plan_id`,
        {
            schema: {
                summary: "Um plano, com previsões, intervalos e motivos",
                params: schemas.PlanPath,
                response: { 200: schemas.Plan, ...schemas.failures },
            },
        },
        ({ id, identity, params }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id)
                return findPlan(query, params)
            }),
    )

    app.put(
        `${plans}/:plan_id/approval`,
        {
            schema: {
                summary: "Aprova um plano proposto",
                description:
                    "Só registra a decisão: nenhum comando é enviado a equipamentos. Cada instalação tem no máximo um plano aprovado em vigor.",
                params: schemas.PlanPath,
                response: { 200: schemas.Plan, ...schemas.failures },
            },
        },
        ({ id, identity, params }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, OPERATORS)
                // Duas aprovações simultâneas não veriam uma à outra.
                await query(
                    "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
                    [`plan/${params.organization_id}/${params.site_id}`],
                )
                const inForce = await query(
                    `SELECT 1 FROM energy_plans
                    WHERE organization_id = $1 AND site_id = $2 AND id <> $3
                        AND status = 'approved' AND ends_at > now()`,
                    [params.organization_id, params.site_id, params.plan_id],
                )
                if (inForce.length > 0)
                    throw new ApiError(
                        409,
                        "plan_in_force",
                        "Já há um plano aprovado em vigor. Cancele-o antes de aprovar outro.",
                    )
                return decide(query, params, "approved", ["proposed"])
            }),
    )

    app.put(
        `${plans}/:plan_id/cancellation`,
        {
            schema: {
                summary: "Cancela um plano proposto ou aprovado",
                params: schemas.PlanPath,
                response: { 200: schemas.Plan, ...schemas.failures },
            },
        },
        ({ id, identity, params }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id, OPERATORS)
                return decide(query, params, "cancelled", [
                    "proposed",
                    "approved",
                ])
            }),
    )
}
