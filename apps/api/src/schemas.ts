import { Type, type Static } from "typebox"

export const Identifier = Type.String({
    pattern: "^[a-z0-9][a-z0-9_-]{0,63}$",
    description: "O mesmo texto usado nos tópicos MQTT",
})
const UserId = Type.String({ format: "uuid" })
const Name = Type.String({ minLength: 1, maxLength: 120, pattern: "\\S" })
const Instant = Type.String({ format: "date-time" })

export const Role = Type.Union([
    Type.Literal("owner"),
    Type.Literal("admin"),
    Type.Literal("operator"),
    Type.Literal("viewer"),
])
export type Role = Static<typeof Role>

const strict = { additionalProperties: false }

export const Organization = Type.Object({
    id: Identifier,
    name: Type.String(),
    role: Role,
    created_at: Instant,
})
export type Organization = Static<typeof Organization>

export const Member = Type.Object({
    user_id: UserId,
    name: Type.Union([Type.String(), Type.Null()]),
    email: Type.Union([Type.String(), Type.Null()]),
    role: Role,
    created_at: Instant,
})
export type Member = Static<typeof Member>

export const Me = Type.Object({
    id: UserId,
    name: Type.Union([Type.String(), Type.Null()]),
    email: Type.Union([Type.String(), Type.Null()]),
})
export type Me = Static<typeof Me>

export const NewOrganization = Type.Object(
    { id: Identifier, name: Name },
    strict,
)
export const OrganizationChanges = Type.Object({ name: Name }, strict)
export const MemberRole = Type.Object({ role: Role }, strict)

export const OrganizationPath = Type.Object({ organization_id: Identifier })
export const MemberPath = Type.Object({
    organization_id: Identifier,
    user_id: UserId,
})

const limit = Type.Integer({ minimum: 1, maximum: 100, default: 50 })
export const IdentifierPage = Type.Object(
    { limit, after: Type.Optional(Identifier) },
    strict,
)
export const MemberPage = Type.Object(
    { limit, after: Type.Optional(UserId) },
    strict,
)

const next = Type.Union([Type.String(), Type.Null()], {
    description: "Valor de `after` para a próxima página; null na última",
})
const TimeCursor = Type.String({
    pattern: "^\\d{1,16}_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$",
})
export const OrganizationList = Type.Object({
    items: Type.Array(Organization),
    next,
})
export const MemberList = Type.Object({ items: Type.Array(Member), next })

const Failure = Type.Object({
    error: Type.Object({
        code: Type.String(),
        message: Type.String(),
        request_id: Type.String(),
    }),
})
/** Respostas de erro documentadas em toda rota. */
export const failures = { "4xx": Failure, "5xx": Failure }

export const Site = Type.Object({
    organization_id: Identifier,
    id: Identifier,
    name: Type.String(),
    timezone: Type.String({ description: "Nome IANA" }),
    created_at: Instant,
})
export type Site = Static<typeof Site>

const Timezone = Type.String({
    minLength: 1,
    maxLength: 64,
    description: "Nome IANA, como America/Sao_Paulo",
})
export const NewSite = Type.Object(
    { id: Identifier, name: Name, timezone: Timezone },
    strict,
)
export const SiteChanges = Type.Partial(
    Type.Object({ name: Name, timezone: Timezone }),
    { ...strict, minProperties: 1 },
)
export const SitePath = Type.Object({
    organization_id: Identifier,
    site_id: Identifier,
})
export const SiteList = Type.Object({ items: Type.Array(Site), next })

export const AssetType = Type.Union([
    Type.Literal("SOLAR_ARRAY"),
    Type.Literal("SOLAR_INVERTER"),
    Type.Literal("BATTERY_SYSTEM"),
    Type.Literal("SMART_METER"),
    Type.Literal("GRID_CONNECTION"),
    Type.Literal("ENERGY_LOAD"),
])
export type AssetType = Static<typeof AssetType>

const Power = Type.Number({ minimum: 0, maximum: 100_000 })
const Percent = Type.Number({ minimum: 0, maximum: 100 })
const Temperature = Type.Number({ minimum: -60, maximum: 150 })

export const Configuration = Type.Partial(
    Type.Object({
        nominal_power_kw: Power,
        capacity_kwh: Type.Number({
            exclusiveMinimum: 0,
            maximum: 1_000_000,
        }),
        min_soc_percent: Percent,
        max_soc_percent: Percent,
        max_charge_kw: Power,
        max_discharge_kw: Power,
        import_limit_kw: Power,
        export_limit_kw: Power,
        min_temperature_c: Temperature,
        max_temperature_c: Temperature,
    }),
    {
        ...strict,
        description:
            "Limites operacionais. Cada tipo de equipamento aceita só os seus.",
    },
)
export type Configuration = Static<typeof Configuration>

const StaleAfter = Type.Integer({
    minimum: 1,
    maximum: 604_800,
    description: "Sem leitura há mais tempo que isto, o dado está atrasado",
})

export const Asset = Type.Object({
    organization_id: Identifier,
    site_id: Identifier,
    id: Identifier,
    type: AssetType,
    name: Type.String(),
    stale_after_seconds: StaleAfter,
    configuration: Configuration,
    credential: Type.Object({
        status: Type.Union([
            Type.Literal("none"),
            Type.Literal("active"),
            Type.Literal("revoked"),
        ]),
        changed_at: Type.Union([Instant, Type.Null()]),
    }),
    created_at: Instant,
})
export type Asset = Static<typeof Asset>

export const NewAsset = Type.Object(
    {
        id: Identifier,
        type: AssetType,
        name: Name,
        stale_after_seconds: Type.Optional(StaleAfter),
        configuration: Type.Optional(Configuration),
    },
    strict,
)
export const AssetChanges = Type.Partial(
    Type.Object({
        name: Name,
        stale_after_seconds: StaleAfter,
        configuration: Configuration,
    }),
    { ...strict, minProperties: 1 },
)
export const AssetPath = Type.Object({
    organization_id: Identifier,
    site_id: Identifier,
    asset_id: Identifier,
})
export const AssetList = Type.Object({ items: Type.Array(Asset), next })

const Disconnected = Type.Boolean({
    description:
        "false quando o broker não confirmou a queda da conexão aberta; repita a operação",
})
export const IssuedCredential = Type.Object({
    username: Type.String(),
    password: Type.String({
        description: "Só aparece nesta resposta; não é possível consultá-la",
    }),
    disconnected: Disconnected,
})
export const RevokedCredential = Type.Object({ disconnected: Disconnected })

const Price = Type.Number({ minimum: 0, maximum: 100_000 })
const PlainDate = Type.String({ format: "date" })

export const TariffPeriod = Type.Object(
    {
        name: Name,
        days: Type.Array(Type.Integer({ minimum: 1, maximum: 7 }), {
            minItems: 1,
            maxItems: 7,
            uniqueItems: true,
            description: "Dias da semana, de 1 (segunda) a 7 (domingo)",
        }),
        start_time: Type.String({ pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" }),
        end_time: Type.String({
            pattern: "^(([01]\\d|2[0-3]):[0-5]\\d|24:00)$",
            description: "Não incluído no período; 24:00 é o fim do dia",
        }),
        import_price_per_kwh: Price,
    },
    strict,
)
export type TariffPeriod = Static<typeof TariffPeriod>

const tariffFields = {
    name: Name,
    currency: Type.String({
        pattern: "^[A-Z]{3}$",
        description: "Código ISO 4217, como BRL",
    }),
    import_price_per_kwh: Type.Number({
        minimum: 0,
        maximum: 100_000,
        description: "Preço fora dos períodos",
    }),
    export_price_per_kwh: Price,
    periods: Type.Array(TariffPeriod, { maxItems: 50 }),
}
export const Tariff = Type.Object({
    valid_from: PlainDate,
    ...tariffFields,
    created_at: Instant,
})
export type Tariff = Static<typeof Tariff>
export const NewTariff = Type.Object(tariffFields, strict)
export const TariffPath = Type.Object({
    organization_id: Identifier,
    site_id: Identifier,
    valid_from: PlainDate,
})
export const TariffList = Type.Object({ items: Type.Array(Tariff), next })
export const TariffPage = Type.Object(
    { limit, after: Type.Optional(PlainDate) },
    strict,
)

export const AuditEvent = Type.Object({
    id: Type.String(),
    occurred_at: Instant,
    user_id: Type.Union([UserId, Type.Null()], {
        description: "null quando a mudança não veio da API",
    }),
    request_id: Type.Union([Type.String(), Type.Null()]),
    action: Type.String({ description: "Como site.created" }),
    target: Type.String(),
    changes: Type.Record(
        Type.String(),
        Type.Object({ before: Type.Unknown(), after: Type.Unknown() }),
    ),
})
export type AuditEvent = Static<typeof AuditEvent>
export const AuditList = Type.Object({ items: Type.Array(AuditEvent), next })
export const AuditPage = Type.Object(
    { limit, after: Type.Optional(Type.String({ pattern: "^\\d{1,18}$" })) },
    strict,
)

const Nullable = Type.Union([Type.Number(), Type.Null()])

const numbers = <Name extends string>(names: Name[], description: string) =>
    Type.Partial(
        Type.Object(
            Object.fromEntries(names.map((name) => [name, Nullable])) as Record<
                Name,
                typeof Nullable
            >,
        ),
        { description },
    )

const Measurements = numbers(
    [
        "power_kw",
        "energy_total_kwh",
        "energy_imported_total_kwh",
        "energy_exported_total_kwh",
        "soc_percent",
        "soh_percent",
        "voltage_v",
        "current_a",
        "frequency_hz",
        "temperature_c",
        "irradiance_w_m2",
        "ambient_temperature_c",
        "module_temperature_c",
    ],
    "Só os campos do tipo de equipamento. Potência positiva: bateria carregando, rede importando.",
)

const Range = {
    from: Type.String({
        format: "date-time",
        description: "ISO 8601 com fuso, codificado para URL",
    }),
    to: Type.String({ format: "date-time" }),
}

export const Reading = Type.Object({
    event_id: Type.String({ format: "uuid" }),
    occurred_at: Instant,
    ingested_at: Instant,
    measurements: Measurements,
})
export type Reading = Static<typeof Reading>
export const ReadingList = Type.Object({ items: Type.Array(Reading), next })
export const ReadingPage = Type.Object(
    {
        ...Range,
        limit: Type.Integer({ minimum: 1, maximum: 1000, default: 100 }),
        after: Type.Optional(TimeCursor),
    },
    strict,
)

export const Aggregate = Type.Object({
    start: Instant,
    samples: Type.Integer({ description: "Quantidade de leituras" }),
    measurements: numbers(
        [
            "power_avg_kw",
            "power_min_kw",
            "power_max_kw",
            "energy_kwh",
            "energy_imported_kwh",
            "energy_exported_kwh",
            "soc_avg_percent",
            "soc_min_percent",
            "soc_max_percent",
            "temperature_avg_c",
            "temperature_min_c",
            "temperature_max_c",
            "voltage_avg_v",
            "voltage_min_v",
            "voltage_max_v",
            "frequency_avg_hz",
            "frequency_min_hz",
            "frequency_max_hz",
            "irradiance_avg_w_m2",
            "irradiance_max_w_m2",
        ],
        "Só os campos do tipo de equipamento. A energia é null quando o contador voltou atrás; depois de uma falha de comunicação, inclui o que passou durante ela.",
    ),
})
export type Aggregate = Static<typeof Aggregate>
export const AggregateList = Type.Object({
    timezone: Type.String({ description: "Fuso da instalação" }),
    items: Type.Array(Aggregate),
})
export const AggregateRange = Type.Object(
    {
        ...Range,
        interval: Type.Union([Type.Literal("hour"), Type.Literal("day")]),
    },
    strict,
)

export const AssetState = Type.Object({
    asset_id: Identifier,
    type: AssetType,
    name: Type.String(),
    status: Type.Union(
        [
            Type.Literal("current"),
            Type.Literal("stale"),
            Type.Literal("unavailable"),
        ],
        {
            description:
                "current: dentro de stale_after_seconds; stale: a última leitura é mais antiga; unavailable: nunca houve leitura",
        },
    ),
    occurred_at: Type.Union([Instant, Type.Null()]),
    ingested_at: Type.Union([Instant, Type.Null()]),
    measurements: Type.Union([Measurements, Type.Null()]),
})
export type AssetState = Static<typeof AssetState>
export const StateList = Type.Object({ items: Type.Array(AssetState), next })

const AlertStatus = Type.Union([
    Type.Literal("open"),
    Type.Literal("acknowledged"),
    Type.Literal("resolved"),
])
const Severity = Type.Union([
    Type.Literal("info"),
    Type.Literal("warning"),
    Type.Literal("critical"),
])
const AlertId = Type.String({ format: "uuid" })

export const Alert = Type.Object({
    id: AlertId,
    site_id: Identifier,
    asset_id: Identifier,
    rule: Type.String({
        description:
            "communication_lost, invalid_readings, soc_out_of_range ou temperature_out_of_range",
    }),
    severity: Severity,
    status: AlertStatus,
    details: Type.Record(Type.String(), Type.Unknown(), {
        description: "O que foi observado na abertura, com o limite em vigor",
    }),
    opened_at: Instant,
    acknowledged_at: Type.Union([Instant, Type.Null()]),
    acknowledged_by: Type.Union([UserId, Type.Null()]),
    resolved_at: Type.Union([Instant, Type.Null()]),
})
export type Alert = Static<typeof Alert>
export const AlertList = Type.Object({ items: Type.Array(Alert), next })
export const AlertPath = Type.Object({
    organization_id: Identifier,
    alert_id: AlertId,
})
export const AlertSearch = Type.Object(
    {
        status: Type.Optional(AlertStatus),
        severity: Type.Optional(Severity),
        acknowledged: Type.Optional(Type.Boolean()),
        site_id: Type.Optional(Identifier),
        asset_id: Type.Optional(Identifier),
        limit,
        after: Type.Optional(TimeCursor),
    },
    strict,
)

export const ServiceHealth = Type.Object({
    service: Type.Union([
        Type.Literal("api"),
        Type.Literal("timescaledb"),
        Type.Literal("emqx"),
        Type.Literal("telemetry-ingestion"),
        Type.Literal("redpanda"),
        Type.Literal("telemetry-processor"),
        Type.Literal("alert-monitor"),
        Type.Literal("outbox-relay"),
    ]),
    status: Type.Union(
        [
            Type.Literal("ok"),
            Type.Literal("not_ready"),
            Type.Literal("unreachable"),
        ],
        {
            description:
                "ok: responde e está pronto; not_ready: responde, mas falta algo de que ele depende; unreachable: não respondeu a tempo",
        },
    ),
})
export type ServiceHealth = Static<typeof ServiceHealth>
export const SystemHealth = Type.Object({
    checked_at: Instant,
    services: Type.Array(ServiceHealth),
})
export type SystemHealth = Static<typeof SystemHealth>
