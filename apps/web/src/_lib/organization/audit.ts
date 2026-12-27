import type { AuditEvent } from "@aton/api/schemas"
import {
    FIELD_INFO,
    type ConfigurationField,
} from "@/_lib/assets/configuration.ts"
import { ROLES } from "./roles.ts"
import { ASSET_TYPES } from "@/_lib/assets/state.ts"

const TARGETS: Record<string, [name: string, feminine: boolean]> = {
    organization: ["Organização", true],
    member: ["Membro", false],
    site: ["Instalação", true],
    asset: ["Equipamento", false],
    tariff: ["Tarifa", true],
}
const VERBS: Record<string, [masculine: string, feminine: string]> = {
    created: ["criado", "criada"],
    updated: ["alterado", "alterada"],
    deleted: ["removido", "removida"],
}

/** "Equipamento alterado". Uma ação nova aparece como veio, em vez de sumir. */
export function auditAction({ action, changes }: AuditEvent): string {
    const [target = "", verb = ""] = action.split(".")
    if (target === "alert") return "Alerta reconhecido"
    if (target === "credential") {
        if (verb === "created") return "Credencial emitida"
        // Emitir de novo depois de revogar limpa a data da revogação.
        return changes.revoked_at?.after
            ? "Credencial revogada"
            : "Credencial trocada"
    }
    const name = TARGETS[target]
    const words = VERBS[verb]
    return name && words ? `${name[0]} ${words[name[1] ? 1 : 0]}` : action
}

const FIELDS: Record<string, string> = {
    id: "Identificador",
    site_id: "Instalação",
    asset_id: "Equipamento",
    user_id: "ID da pessoa",
    name: "Nome",
    role: "Papel",
    type: "Tipo",
    timezone: "Fuso",
    stale_after_seconds: "Atrasado depois de (s)",
    configuration: "Limites",
    valid_from: "Vale a partir de",
    currency: "Moeda",
    import_price_per_kwh: "Preço de compra por kWh",
    export_price_per_kwh: "Preço de venda por kWh",
    periods: "Períodos",
    changed_at: "Emitida em",
    revoked_at: "Revogada em",
    acknowledged_at: "Reconhecido em",
    acknowledged_by: "Reconhecido por",
}

function valueText(field: string, value: unknown): string {
    if (value === null || value === undefined) return "—"
    if (field === "role") return ROLES[value as keyof typeof ROLES] ?? "—"
    if (field === "type")
        return ASSET_TYPES[value as keyof typeof ASSET_TYPES] ?? "—"
    if (typeof value === "number") return value.toLocaleString("pt-BR")
    if (typeof value !== "object") return String(value)
    if (Array.isArray(value))
        return value.length === 0
            ? "nenhum"
            : value.map((item: { name?: string }) => item.name ?? "").join(", ")
    const limits = Object.entries(value).map(([name, limit]) => {
        const info = FIELD_INFO[name as ConfigurationField]
        return info ? `${info.label}: ${limit} ${info.unit}` : name
    })
    return limits.length > 0 ? limits.join(", ") : "nenhum"
}

/** Uma linha por campo que mudou. */
export function auditChanges({ changes }: AuditEvent): string[] {
    return Object.entries(changes).map(([field, { before, after }]) => {
        const label = FIELDS[field] ?? field
        const now = valueText(field, after)
        const old = valueText(field, before)
        if (before === null || before === undefined) return `${label}: ${now}`
        if (after === null || after === undefined) return `${label}: era ${old}`
        return `${label}: de ${old} para ${now}`
    })
}
