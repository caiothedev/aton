import { headers } from "next/headers"
import { notFound, redirect } from "next/navigation"
import { cache } from "react"
import type {
    Aggregate,
    Alert,
    Asset,
    AssetState,
    AuditEvent,
    Invitation,
    InvitationPreview,
    Me,
    Member,
    Organization,
    Plan,
    PlanningCheck,
    PlanSummary,
    Reading,
    Site,
    SystemHealth,
    Tariff,
} from "@aton/api/schemas"
import { PATH_HEADER } from "@/proxy.ts"
import { config } from "./config.ts"
import { sessionId, sessions } from "./session.ts"

const TIMEOUT_MS = 10_000

/** Sem sessão, leva ao login e volta para esta página depois. */
async function accessToken(): Promise<string> {
    const token = await sessions.accessToken(await sessionId())
    if (token) return token
    const here = (await headers()).get(PATH_HEADER) ?? "/"
    redirect(`/auth/login?return_to=${encodeURIComponent(here)}`)
}

/** Lê da API em nome de quem está na página. */
const get = cache(async (path: string): Promise<unknown> => {
    const token = await accessToken()
    const response = await fetch(`${config().apiUrl}/api/v1${path}`, {
        headers: { authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    // Um endereço digitado errado chega como 400: o ID nem tem o formato certo.
    if (response.status === 404 || response.status === 400) notFound()
    if (!response.ok) throw new Error(`API: ${path}: HTTP ${response.status}`)
    return response.json()
})

/** Todas as páginas de uma lista. */
const list = cache(async (path: string): Promise<unknown[]> => {
    const items: unknown[] = []
    let after: string | null = null
    do {
        const page = (await get(
            `${path}?limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`,
        )) as { items: unknown[]; next: string | null }
        items.push(...page.items)
        after = page.next
    } while (after)
    return items
})

const org = (id: string) => `/organizations/${encodeURIComponent(id)}`
const site = (id: string, siteId: string) =>
    `${org(id)}/sites/${encodeURIComponent(siteId)}`

const path = (asset: Asset) =>
    `${site(asset.organization_id, asset.site_id)}/assets/${encodeURIComponent(asset.id)}`
const range = (from: number, to: number) =>
    `from=${new Date(from).toISOString()}&to=${new Date(to).toISOString()}`

const READINGS = 1000

interface Page<Item> {
    items: Item[]
    next: string | null
}

const query = (search: Record<string, string | undefined>) =>
    new URLSearchParams(
        Object.entries({ limit: "50", ...search }).filter(
            (entry): entry is [string, string] => entry[1] !== undefined,
        ),
    )

export const api = {
    /** Leituras do período, ou null se forem mais que `maxPages` páginas delas. */
    readings: async (
        asset: Asset,
        from: number,
        to: number,
        maxPages: number,
    ): Promise<Reading[] | null> => {
        const items: Reading[] = []
        let after: string | null = null
        for (let n = 0; n < maxPages; n++) {
            const page = (await get(
                `${path(asset)}/readings?${range(from, to)}&limit=${READINGS}${after ? `&after=${after}` : ""}`,
            )) as { items: Reading[]; next: string | null }
            items.push(...page.items)
            after = page.next
            if (!after) return items
        }
        return null
    },
    aggregates: async (
        asset: Asset,
        from: number,
        to: number,
        interval: "hour" | "day",
    ): Promise<Aggregate[]> => {
        const { items } = (await get(
            `${path(asset)}/aggregates?${range(from, to)}&interval=${interval}`,
        )) as { items: Aggregate[] }
        return items
    },
    me: () => get("/me") as Promise<Me>,
    systemHealth: () => get("/system/health") as Promise<SystemHealth>,
    organizations: () => list("/organizations") as Promise<Organization[]>,
    organization: (id: string) => get(org(id)) as Promise<Organization>,
    members: (id: string) => list(`${org(id)}/members`) as Promise<Member[]>,
    sites: (id: string) => list(`${org(id)}/sites`) as Promise<Site[]>,
    site: (id: string, siteId: string) =>
        get(site(id, siteId)) as Promise<Site>,
    assets: (id: string, siteId: string) =>
        list(`${site(id, siteId)}/assets`) as Promise<Asset[]>,
    asset: (id: string, siteId: string, assetId: string) =>
        get(
            `${site(id, siteId)}/assets/${encodeURIComponent(assetId)}`,
        ) as Promise<Asset>,
    tariffs: (id: string, siteId: string) =>
        list(`${site(id, siteId)}/tariffs`) as Promise<Tariff[]>,
    /** Só para quem administra a organização. */
    invitations: (id: string) =>
        list(`${org(id)}/invitations`) as Promise<Invitation[]>,
    /** O convite de um token, ou null se ele não vale mais. */
    invitation: async (token: string): Promise<InvitationPreview | null> => {
        const response = await fetch(
            `${config().apiUrl}/api/v1/invitations/preview`,
            {
                method: "POST",
                headers: {
                    authorization: `Bearer ${await accessToken()}`,
                    "content-type": "application/json",
                },
                body: JSON.stringify({ token }),
                cache: "no-store",
                signal: AbortSignal.timeout(TIMEOUT_MS),
            },
        )
        if (response.status === 404 || response.status === 400) return null
        if (!response.ok)
            throw new Error(`API: invitation: HTTP ${response.status}`)
        return (await response.json()) as InvitationPreview
    },
    /** Uma página, da mais nova à mais antiga. */
    alerts: (id: string, search: Record<string, string | undefined>) =>
        get(`${org(id)}/alerts?${query(search)}`) as Promise<Page<Alert>>,
    audit: (id: string, after: string | undefined) =>
        get(`${org(id)}/audit-events?${query({ after })}`) as Promise<
            Page<AuditEvent>
        >,
    planning: (id: string, siteId: string) =>
        get(`${site(id, siteId)}/planning`) as Promise<PlanningCheck>,
    /** Uma página, do mais novo ao mais antigo. */
    plans: (
        id: string,
        siteId: string,
        search: Record<string, string | undefined>,
    ) =>
        get(`${site(id, siteId)}/energy-plans?${query(search)}`) as Promise<
            Page<PlanSummary>
        >,
    plan: (id: string, siteId: string, planId: string) =>
        get(
            `${site(id, siteId)}/energy-plans/${encodeURIComponent(planId)}`,
        ) as Promise<Plan>,
    states: (id: string, siteId: string) =>
        list(`${site(id, siteId)}/state`) as Promise<AssetState[]>,
}
