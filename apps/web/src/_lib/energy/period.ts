/** Datas sem horário são texto, YYYY-MM-DD, sempre no fuso da instalação. */
export type PlainDate = string

export const PERIODS = { day: 1, week: 7, month: 30, year: 365 } as const
export type PeriodKind = keyof typeof PERIODS

export interface Period {
    kind: PeriodKind
    first: PlainDate
    /** Incluída. */
    last: PlainDate
    /** Instantes, em milissegundos; `to` não está incluído. */
    from: number
    to: number
    /** Data final do período vizinho; `next` é null quando seria só futuro. */
    previous: PlainDate
    next: PlainDate | null
}

const DAY_MS = 86_400_000

const utc = (date: PlainDate) => Date.parse(`${date}T00:00:00Z`)
const plain = (ms: number): PlainDate => new Date(ms).toISOString().slice(0, 10)

export const addDays = (date: PlainDate, days: number): PlainDate =>
    plain(utc(date) + days * DAY_MS)

/** Primeiro dia do mês, com um deslocamento em meses. */
export function monthStart(date: PlainDate, offset = 0): PlainDate {
    const [year = 0, month = 1] = date.split("-").map(Number)
    return plain(Date.UTC(year, month - 1 + offset, 1))
}

const formats = new Map<string, Intl.DateTimeFormat>()
/** Data e hora de um instante no fuso, como números. */
export function local(instant: number, timeZone: string) {
    let format = formats.get(timeZone)
    if (!format) {
        format = new Intl.DateTimeFormat("en-US", {
            timeZone,
            hourCycle: "h23",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        })
        formats.set(timeZone, format)
    }
    const parts: Record<string, string> = {}
    for (const { type, value } of format.formatToParts(instant))
        parts[type] = value
    return {
        date: `${parts.year}-${parts.month}-${parts.day}`,
        hour: Number(parts.hour),
        minute: Number(parts.minute),
    }
}

/** Primeiro instante de uma data no fuso. Nem todo dia começa à meia-noite. */
export function startOf(date: PlainDate, timeZone: string): number {
    const midnight = utc(date)
    const shift = (instant: number) => {
        const { date, hour, minute } = local(instant, timeZone)
        return utc(date) + (hour * 60 + minute) * 60_000 - instant
    }
    const guess = midnight - shift(midnight)
    // Perto de uma troca de horário de verão, o deslocamento muda no caminho.
    const candidates = [guess, midnight - shift(guess)].filter(
        (instant) => local(instant, timeZone).date === date,
    )
    return candidates.length > 0 ? Math.min(...candidates) : guess
}

const isDate = (value: unknown): value is PlainDate =>
    typeof value === "string" &&
    /^(19|20)\d{2}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(utc(value)) &&
    plain(utc(value)) === value

/** Lê o período do endereço; o que não valer vira o dia de hoje. */
export function parsePeriod(
    search: { period?: unknown; date?: unknown },
    allowed: PeriodKind[],
    timeZone: string,
    now: number,
): Period {
    const kind =
        allowed.find((kind) => kind === search.period) ??
        (allowed[0] as PeriodKind)
    const today = local(now, timeZone).date
    // Não há o que mostrar no futuro.
    const last =
        isDate(search.date) && search.date < today ? search.date : today
    // Um ano são 12 meses inteiros, menos o que falta do último.
    const first =
        kind === "year"
            ? monthStart(last, -11)
            : addDays(last, 1 - PERIODS[kind])
    const step = (sign: number) =>
        kind === "year"
            ? sign < 0
                ? addDays(monthStart(last), -1)
                : addDays(monthStart(last, 2), -1)
            : addDays(last, sign * PERIODS[kind])
    const next = last < today ? step(1) : null
    return {
        kind,
        first,
        last,
        from: startOf(first, timeZone),
        to: startOf(addDays(last, 1), timeZone),
        previous: step(-1),
        next: next && next > today ? today : next,
    }
}

const dayMonth = (date: PlainDate) => date.split("-").reverse().slice(0, 2)

export function periodText({ first, last }: Period): string {
    const full = (date: PlainDate) => date.split("-").reverse().join("/")
    if (first === last) return full(first)
    return first.slice(0, 4) === last.slice(0, 4)
        ? `${dayMonth(first).join("/")} a ${full(last)}`
        : `${full(first)} a ${full(last)}`
}
