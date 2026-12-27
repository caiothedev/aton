const number = (digits: number) =>
    new Intl.NumberFormat("pt-BR", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    })
const two = number(2)
const one = number(1)

export const kw = (value: number) => `${two.format(value)} kW`
export const percent = (value: number) => `${one.format(value)}%`
export const kwh = (value: number) => `${two.format(value)} kWh`
export const celsius = (value: number) => `${one.format(value)} °C`

/** Horário no fuso da instalação, com o fuso visível: 14:02 (BRT). */
export function siteTime(instant: string | number, timeZone: string): string {
    const parts = new Intl.DateTimeFormat("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone,
        timeZoneName: "short",
    }).formatToParts(new Date(instant))
    const part = (type: string) =>
        parts.find((item) => item.type === type)?.value ?? ""
    return `${part("hour")}:${part("minute")} (${part("timeZoneName")})`
}

export function siteDateTime(instant: string | number, timeZone: string) {
    const date = new Intl.DateTimeFormat("pt-BR", {
        dateStyle: "short",
        timeZone,
    }).format(new Date(instant))
    return `${date}, ${siteTime(instant, timeZone)}`
}

const MINUTE = 60
const HOUR = 60 * MINUTE

const DAY = 24 * HOUR

/** "12 min", na maior unidade que cabe. */
export function duration(ms: number): string {
    const seconds = Math.max(0, Math.floor(ms / 1000))
    if (seconds < MINUTE) return `${seconds} s`
    if (seconds < HOUR) return `${Math.floor(seconds / MINUTE)} min`
    if (seconds < 2 * DAY) return `${Math.floor(seconds / HOUR)} h`
    return `${Math.floor(seconds / DAY)} dias`
}

/** "há 12 min". A partir de 24 horas, use a data. */
export const elapsed = (ms: number) => `há ${duration(ms)}`
