import type { Alert } from "@aton/api/schemas"
import {
    celsius,
    duration,
    percent,
    siteDateTime,
} from "@/_lib/shared/format.ts"

const SEVERITY: Record<Alert["severity"], number> = {
    critical: 0,
    warning: 1,
    info: 2,
}

/** Um alerta crítico fica visível até ser reconhecido, mesmo depois de resolvido. */
export const needsAttention = (alert: Alert) =>
    alert.resolved_at === null ||
    (alert.severity === "critical" && alert.acknowledged_at === null)

/** Os que pedem atenção: os mais graves primeiro e, entre iguais, os mais novos. */
export const pending = (alerts: Alert[]) =>
    alerts
        .filter(needsAttention)
        .sort(
            (a, b) =>
                SEVERITY[a.severity] - SEVERITY[b.severity] ||
                Date.parse(b.opened_at) - Date.parse(a.opened_at),
        )

export const SEVERITY_LABEL: Record<Alert["severity"], string> = {
    critical: "Crítico",
    warning: "Atenção",
    info: "Informativo",
}

/** O estado, separado da gravidade. Resolvido e reconhecido podem valer juntos. */
export function alertStatus(alert: Alert): string {
    if (alert.resolved_at)
        return alert.acknowledged_at
            ? "Resolvido"
            : "Resolvido, não reconhecido"
    return alert.acknowledged_at ? "Reconhecido" : "Aberto"
}

/** "Resolvido depois de 12 min · Reconhecido por Ana, 27/12/2026, 14:02 (BRT)" */
export function alertOutcome(
    alert: Alert,
    timeZone: string,
    nameOf: (user: string) => string,
): string {
    const parts: string[] = []
    if (alert.resolved_at)
        parts.push(
            `Resolvido depois de ${duration(Date.parse(alert.resolved_at) - Date.parse(alert.opened_at))}`,
        )
    if (alert.acknowledged_at)
        parts.push(
            `Reconhecido por ${alert.acknowledged_by ? nameOf(alert.acknowledged_by) : "alguém"}, ${siteDateTime(alert.acknowledged_at, timeZone)}`,
        )
    return parts.join(" · ")
}

const REASONS: Record<string, string> = {
    contract_violation: "fora do formato ou da faixa aceita",
    occurred_at_in_future: "com horário no futuro",
    occurred_at_too_old: "com horário antigo demais",
}

function outOfRange(
    details: Alert["details"],
    name: string,
    format: (value: number) => string,
) {
    const number = (key: string) =>
        typeof details[key] === "number" ? details[key] : undefined
    const value = number(name)
    const min = number(`min_${name}`)
    const max = number(`max_${name}`)
    if (value === undefined) return "fora dos limites"
    if (min !== undefined && value < min)
        return `em ${format(value)}, abaixo do mínimo de ${format(min)}`
    if (max !== undefined && value > max)
        return `em ${format(value)}, acima do máximo de ${format(max)}`
    return `em ${format(value)}, fora dos limites`
}

/** O que aconteceu, com o valor do momento em que o alerta abriu. */
export function alertText({ rule, details }: Alert): string {
    switch (rule) {
        case "communication_lost":
            return "Sem comunicação"
        case "invalid_readings":
            return `Leituras descartadas, ${REASONS[String(details.reason)] ?? "recusadas pela plataforma"}`
        case "soc_out_of_range":
            return `Estado de carga (SOC) ${outOfRange(details, "soc_percent", percent)}`
        case "temperature_out_of_range":
            return `Temperatura ${outOfRange(details, "temperature_c", celsius)}`
        default:
            return rule
    }
}
