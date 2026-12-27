import type { Tariff, TariffPeriod } from "@aton/api/schemas"

const DAYS = ["seg.", "ter.", "qua.", "qui.", "sex.", "sáb.", "dom."]
export const WEEK = DAYS.map((text, index) => [index + 1, text] as const)

/** "seg. a sex." para dias seguidos; senão, um a um. */
export function daysText(days: number[]): string {
    const sorted = [...days].sort((a, b) => a - b)
    const [first = 1] = sorted
    const last = sorted.at(-1) ?? first
    const name = (day: number) => DAYS[day - 1] ?? ""
    if (sorted.length === 7) return "todos os dias"
    if (sorted.length > 2 && last - first === sorted.length - 1)
        return `${name(first)} a ${name(last)}`
    return sorted.map(name).join(", ")
}

export const priceText = (value: number, currency: string) =>
    `${new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency,
        minimumFractionDigits: 2,
        maximumFractionDigits: 6,
    }).format(value)}/kWh`

export const plainDate = (date: string) => date.split("-").reverse().join("/")

export interface DatedTariff {
    tariff: Tariff
    status: "Futura" | "Em vigor" | "Encerrada"
}

/** Da mais nova à mais antiga. Cada uma vale até o início da próxima. */
export function dated(tariffs: Tariff[], today: string): DatedTariff[] {
    const sorted = [...tariffs].sort((a, b) =>
        a.valid_from < b.valid_from ? 1 : -1,
    )
    const current = sorted.find(({ valid_from }) => valid_from <= today)
    return sorted.map((tariff) => ({
        tariff,
        status:
            tariff.valid_from > today
                ? "Futura"
                : tariff === current
                  ? "Em vigor"
                  : "Encerrada",
    }))
}

/** O primeiro problema dos períodos, dito antes de enviar. */
export function periodsProblem(periods: TariffPeriod[]): string | null {
    for (const { name, days, start_time, end_time } of periods) {
        if (days.length === 0) return `Escolha ao menos um dia para ${name}.`
        if (start_time >= end_time)
            return `Em ${name}, o fim precisa ser depois do início. Para virar a noite, crie dois períodos.`
    }
    for (const [index, a] of periods.entries())
        for (const b of periods.slice(index + 1))
            if (
                a.start_time < b.end_time &&
                b.start_time < a.end_time &&
                a.days.some((day) => b.days.includes(day))
            )
                return `${a.name} e ${b.name} se sobrepõem.`
    return null
}
