import type { FastifyPluginAsyncTypebox } from "@fastify/type-provider-typebox"
import { cursorOf, instant, page, requireRole, requireSite } from "./access.ts"
import type { Database, Query } from "./database.ts"
import { ApiError, notFound } from "./errors.ts"
import * as schemas from "./schemas.ts"
import type { Aggregate, AssetState, AssetType, Reading } from "./schemas.ts"

type Kind = "battery" | "grid" | "load" | "solar"

/** Que leitura cada tipo de equipamento envia. */
const KINDS: Record<AssetType, Kind> = {
    BATTERY_SYSTEM: "battery",
    ENERGY_LOAD: "load",
    GRID_CONNECTION: "grid",
    SMART_METER: "grid",
    SOLAR_ARRAY: "solar",
    SOLAR_INVERTER: "solar",
}

/**
 * Colunas de cada leitura e dos agregados horários dela. As consultas são montadas
 * só com os nomes daqui; o que vem do cliente vai sempre como parâmetro.
 */
const COLUMNS: Record<
    Kind,
    { reading: string[]; aggregate: string[]; counters: string[] }
> = {
    battery: {
        reading: [
            "soc_percent",
            "soh_percent",
            "voltage_v",
            "current_a",
            "temperature_c",
            "power_kw",
        ],
        aggregate: [
            "power_avg_kw",
            "power_min_kw",
            "power_max_kw",
            "soc_avg_percent",
            "soc_min_percent",
            "soc_max_percent",
            "temperature_avg_c",
            "temperature_min_c",
            "temperature_max_c",
        ],
        counters: [],
    },
    grid: {
        reading: [
            "power_kw",
            "energy_imported_total_kwh",
            "energy_exported_total_kwh",
            "voltage_v",
            "frequency_hz",
        ],
        aggregate: [
            "power_avg_kw",
            "power_min_kw",
            "power_max_kw",
            "voltage_avg_v",
            "voltage_min_v",
            "voltage_max_v",
            "frequency_avg_hz",
            "frequency_min_hz",
            "frequency_max_hz",
        ],
        counters: ["energy_imported", "energy_exported"],
    },
    load: {
        reading: ["power_kw", "energy_total_kwh"],
        aggregate: ["power_avg_kw", "power_min_kw", "power_max_kw"],
        counters: ["energy"],
    },
    solar: {
        reading: [
            "irradiance_w_m2",
            "ambient_temperature_c",
            "module_temperature_c",
            "power_kw",
            "energy_total_kwh",
        ],
        aggregate: [
            "power_avg_kw",
            "power_min_kw",
            "power_max_kw",
            "irradiance_avg_w_m2",
            "irradiance_max_w_m2",
        ],
        counters: ["energy"],
    },
}

const measurements = (fields: [name: string, value: string][]) =>
    `json_build_object(${fields.map(([name, value]) => `'${name}', ${value}`).join(", ")})`

const IN_ASSET = "organization_id = $1 AND site_id = $2 AND asset_id = $3"

function readingsQuery(kind: Kind) {
    const fields = COLUMNS[kind].reading.map((name): [string, string] => [
        name,
        name,
    ])
    return `SELECT event_id, occurred_at, ingested_at,
            ${measurements(fields)} AS measurements,
            ${cursorOf("occurred_at", "event_id")} AS cursor
        FROM member_${kind}_readings
        WHERE ${IN_ASSET} AND occurred_at < $5
            AND occurred_at >= greatest($4::timestamptz, ${instant("$6")})
            AND ($6::bigint IS NULL OR (occurred_at, event_id) > (${instant("$6")}, $7::uuid))
        ORDER BY occurred_at, event_id LIMIT $8`
}

/** Média ponderada pelas amostras: uma hora com falhas pesa menos no dia. */
function combine(name: string): string {
    if (name.includes("_min_")) return `min(${name})`
    if (name.includes("_max_")) return `max(${name})`
    return `sum(${name} * samples) / sum(samples)`
}

/**
 * A energia de uma hora é o avanço do contador desde a leitura anterior a ela, então
 * a soma das horas não perde o que passou entre elas. Se o contador voltou atrás
 * (medidor trocado ou zerado), a energia é desconhecida, e não zero.
 */
function aggregatesQuery(kind: Kind) {
    const { aggregate, counters } = COLUMNS[kind]
    const view = `member_${kind}_hourly`
    const advance = counters.map((name) => {
        const at = (extreme: string) => `${name}_total_${extreme}_kwh`
        const previous = `coalesce(lag(${at("last")}) OVER (ORDER BY bucket), ${at("first")})`
        return `, CASE WHEN ${at("first")} = ${at("min")} AND ${at("last")} = ${at("max")}
                AND ${at("first")} >= ${previous}
                THEN ${at("last")} - ${previous} END AS ${name}_kwh`
    })
    const fields = [
        ...aggregate.map((name): [string, string] => [name, combine(name)]),
        ...counters.map((name): [string, string] => [
            `${name}_kwh`,
            `CASE WHEN count(*) = count(${name}_kwh) THEN sum(${name}_kwh) END`,
        ]),
    ]
    return `WITH period AS (
            SELECT date_trunc($6, $4::timestamptz, $7) AS start
        ), hours AS (
            SELECT *${advance.join("")}
            FROM ${view}
            WHERE ${IN_ASSET} AND bucket < $5 AND bucket >= coalesce(
                (SELECT max(bucket) FROM ${view}
                    WHERE ${IN_ASSET} AND bucket < (SELECT start FROM period)),
                (SELECT start FROM period)
            )
        )
        SELECT date_trunc($6, bucket, $7) AS start, sum(samples)::float8 AS samples,
            ${measurements(fields)} AS measurements
        FROM hours WHERE bucket >= (SELECT start FROM period)
        GROUP BY 1 ORDER BY 1`
}

const KIND_OF_TYPE = `CASE a.type ${Object.entries(KINDS)
    .map(([type, kind]) => `WHEN '${type}' THEN '${kind}'`)
    .join(" ")} END`

export const STATE = `SELECT a.id AS asset_id, a.type, a.name,
        CASE
            WHEN l.occurred_at IS NULL THEN 'unavailable'
            WHEN l.occurred_at < now() - make_interval(secs => a.stale_after_seconds) THEN 'stale'
            ELSE 'current'
        END AS status,
        l.occurred_at, l.ingested_at, l.measurements
    FROM assets a
    LEFT JOIN latest_readings l
        ON (l.organization_id, l.site_id, l.asset_id, l.kind)
            = (a.organization_id, a.site_id, a.id, ${KIND_OF_TYPE})
    WHERE a.organization_id = $1 AND a.site_id = $2`

const DAY_MS = 24 * 3600 * 1000

/** Limita o que uma requisição pode custar ao banco. */
export function checkRange(from: string, to: string, maxDays: number): void {
    const duration = Date.parse(to) - Date.parse(from)
    const invalid = (message: string) =>
        new ApiError(400, "invalid_range", message)
    if (!(duration > 0)) throw invalid("from deve ser anterior a to")
    if (duration > maxDays * DAY_MS)
        throw invalid(`O período máximo desta consulta é de ${maxDays} dias`)
}

const MAX_DAYS = { readings: 7, hour: 31, day: 366 }

interface Path {
    organization_id: string
    site_id: string
    asset_id: string
}

const keys = (path: Path) => [path.organization_id, path.site_id, path.asset_id]

async function findSource(query: Query, path: Path) {
    await requireRole(query, path.organization_id)
    const [asset] = await query<{ type: AssetType; timezone: string }>(
        `SELECT a.type, s.timezone FROM assets a
        JOIN sites s ON (s.organization_id, s.id) = (a.organization_id, a.site_id)
        WHERE a.organization_id = $1 AND a.site_id = $2 AND a.id = $3`,
        keys(path),
    )
    if (!asset) throw notFound("Equipamento")
    return { kind: KINDS[asset.type], timezone: asset.timezone }
}

export const telemetryRoutes: FastifyPluginAsyncTypebox<{
    database: Database
}> = async (app, { database }) => {
    const site = "/organizations/:organization_id/sites/:site_id"
    const asset = `${site}/assets/:asset_id`

    app.get(
        `${site}/state`,
        {
            schema: {
                summary: "Estado atual dos equipamentos de uma instalação",
                params: schemas.SitePath,
                querystring: schemas.IdentifierPage,
                response: { 200: schemas.StateList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: { limit, after } }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireSite(query, params)
                return page(
                    await query<AssetState>(
                        `${STATE} AND a.id > $3 ORDER BY a.id LIMIT $4`,
                        [
                            params.organization_id,
                            params.site_id,
                            after ?? "",
                            limit + 1,
                        ],
                    ),
                    limit,
                    (state) => state.asset_id,
                )
            }),
    )

    app.get(
        `${asset}/state`,
        {
            schema: {
                summary: "Estado atual de um equipamento",
                params: schemas.AssetPath,
                response: { 200: schemas.AssetState, ...schemas.failures },
            },
        },
        ({ id, identity, params }) =>
            database.asUser({ id, identity }, async (query) => {
                await requireRole(query, params.organization_id)
                const [state] = await query<AssetState>(
                    `${STATE} AND a.id = $3`,
                    keys(params),
                )
                if (!state) throw notFound("Equipamento")
                return state
            }),
    )

    app.get(
        `${asset}/readings`,
        {
            schema: {
                summary:
                    "Leituras de um equipamento, da mais antiga à mais nova",
                description: `Inclui \`from\` e exclui \`to\`. Até ${MAX_DAYS.readings} dias por consulta; para períodos maiores, use os agregados. As leituras são guardadas por 1 ano.`,
                params: schemas.AssetPath,
                querystring: schemas.ReadingPage,
                response: { 200: schemas.ReadingList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: { from, to, limit, after } }) => {
            checkRange(from, to, MAX_DAYS.readings)
            const [time = null, event = null] = after?.split("_") ?? []
            return database.asUser({ id, identity }, async (query) => {
                const { kind } = await findSource(query, params)
                return page(
                    await query<Reading & { cursor: string }>(
                        readingsQuery(kind),
                        [...keys(params), from, to, time, event, limit + 1],
                    ),
                    limit,
                    (reading) => reading.cursor,
                )
            })
        },
    )

    app.get(
        `${asset}/aggregates`,
        {
            schema: {
                summary: "Leituras de um equipamento resumidas por hora ou dia",
                description: `Períodos sem leitura não aparecem. Os dias seguem o fuso da instalação, e o primeiro período vem inteiro, mesmo que \`from\` caia no meio dele. A hora em que \`to\` cai também entra inteira; para terminar antes dela, use uma hora cheia. Até ${MAX_DAYS.hour} dias por hora e ${MAX_DAYS.day} por dia.`,
                params: schemas.AssetPath,
                querystring: schemas.AggregateRange,
                response: { 200: schemas.AggregateList, ...schemas.failures },
            },
        },
        ({ id, identity, params, query: { from, to, interval } }) => {
            checkRange(from, to, MAX_DAYS[interval])
            return database.asUser({ id, identity }, async (query) => {
                const { kind, timezone } = await findSource(query, params)
                const items = await query<Aggregate>(aggregatesQuery(kind), [
                    ...keys(params),
                    from,
                    to,
                    interval,
                    // As horas do banco são cheias em UTC.
                    interval === "day" ? timezone : "UTC",
                ])
                return { timezone, items }
            })
        },
    )
}
