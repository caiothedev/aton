import { addDays, local, startOf, type PlainDate } from "./period.ts"

export interface Tick {
    at: number
    label: string
}

const HOUR_MS = 3_600_000
const MONTHS = [
    ...["jan.", "fev.", "mar.", "abr.", "mai.", "jun."],
    ...["jul.", "ago.", "set.", "out.", "nov.", "dez."],
]

const dayMonth = (date: PlainDate) =>
    date.split("-").reverse().slice(0, 2).join("/")
export const monthLabel = (date: PlainDate) =>
    `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`

/** Marcas do eixo do tempo no fuso da instalação, no máximo uma a cada `minGap` px. */
export function timeTicks(
    from: number,
    to: number,
    timeZone: string,
    width: number,
    minGap = 56,
): Tick[] {
    const most = Math.max(2, Math.floor(width / minGap))
    const hours = (to - from) / HOUR_MS
    if (hours <= 26) {
        const step = [1, 2, 3, 6, 12].find((step) => hours / step <= most) ?? 12
        const ticks: Tick[] = []
        for (let at = from; at < to; at += HOUR_MS) {
            const { hour, minute } = local(at, timeZone)
            if (hour % step === 0 && minute === 0)
                ticks.push({ at, label: `${String(hour).padStart(2, "0")}:00` })
        }
        return ticks
    }
    const days = Math.round(hours / 24)
    const step = [1, 2, 5, 7, 10, 15].find((step) => days / step <= most) ?? 30
    const first = local(from, timeZone).date
    return Array.from({ length: Math.ceil(days / step) }, (_, n) => {
        const date = addDays(first, n * step)
        return { at: startOf(date, timeZone), label: dayMonth(date) }
    })
}
