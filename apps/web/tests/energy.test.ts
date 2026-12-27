import { describe, expect, test } from "vitest"
import { parsePeriod, periodText, startOf } from "@/_lib/energy/period.ts"
import {
    energyBuckets,
    extreme,
    fillBuckets,
    hourlyPoints,
    readingPoints,
    sumPoints,
    total,
} from "@/_lib/energy/series.ts"
import { timeTicks } from "@/_lib/energy/ticks.ts"

const zone = "America/Sao_Paulo"
const at = (text: string) => Date.parse(text)

describe("períodos", () => {
    test("o dia começa no primeiro instante dele no fuso da instalação", () => {
        const starts = {
            "2026-01-15": "2026-01-15T03:00:00Z",
            // Com o horário de verão, este dia começou à 1h.
            "2018-11-04": "2018-11-04T03:00:00Z",
            // E à meia-noite deste, o relógio voltou para as 23h da véspera.
            "2018-02-18": "2018-02-18T03:00:00Z",
        }
        for (const [date, instant] of Object.entries(starts))
            expect(startOf(date, zone), date).toBe(at(instant))
        expect(startOf("2026-03-29", "Europe/Lisbon")).toBe(
            at("2026-03-29T00:00:00Z"),
        )
        expect(startOf("2026-01-15", "Asia/Kolkata")).toBe(
            at("2026-01-14T18:30:00Z"),
        )
    })

    const now = at("2026-12-28T01:00:00Z") // 27/12, 22h em São Paulo
    const parse = (period?: string, date?: string) =>
        parsePeriod({ period, date }, ["day", "week", "year"], zone, now)

    test("o padrão é hoje, e o futuro não existe", () => {
        for (const date of [undefined, "2027-01-01", "2026-02-30", "x"])
            expect(parse(undefined, date)).toMatchObject({
                kind: "day",
                first: "2026-12-27",
                last: "2026-12-27",
                previous: "2026-12-26",
                next: null,
            })
        expect(parse("month").kind).toBe("day")
    })

    test("semana e ano têm vizinhos que não passam de hoje", () => {
        const week = parse("week", "2026-12-25")
        expect(week).toMatchObject({
            first: "2026-12-19",
            previous: "2026-12-18",
            next: "2026-12-27",
        })
        expect(week.to - week.from).toBe(7 * 86_400_000)
        expect(periodText(week)).toBe("19/12 a 25/12/2026")
        const year = parse("year", "2026-03-10")
        expect(year).toMatchObject({
            first: "2025-04-01",
            previous: "2026-02-28",
            next: "2026-04-30",
        })
        expect(periodText(year)).toBe("01/04/2025 a 10/03/2026")
    })
})

describe("séries", () => {
    const reading = (minute: number, power_kw: number) => ({
        occurred_at: new Date(minute * 60_000).toISOString(),
        measurements: { power_kw },
    })

    test("uma falha de comunicação interrompe a linha", () => {
        const points = readingPoints(
            [reading(0, 1), reading(5, 2), reading(11, 3)],
            "power_kw",
            5 * 60_000,
        )
        expect(points.map(({ value }) => value)).toEqual([1, 2, null, 3])
        const hour = (n: number) => ({
            start: new Date(n * 3_600_000).toISOString(),
            measurements: { power_avg_kw: n },
        })
        expect(
            hourlyPoints([hour(0), hour(1), hour(3)], "power_avg_kw").map(
                ({ value }) => value,
            ),
        ).toEqual([0, 1, null, 3])
    })

    test("a soma só vale onde todos os equipamentos têm leitura", () => {
        const step = 300_000
        const a = [0, 1, 2].map((n) => ({ at: n * step + 10, value: 1 }))
        const b = [
            { at: 20, value: 2 },
            { at: 30, value: 4 },
            { at: 2 * step, value: 2 },
        ]
        expect(sumPoints([a, b], step).map(({ value }) => value)).toEqual([
            4,
            null,
            3,
        ])
        expect(sumPoints([a], step)).toBe(a)
        expect(sumPoints([[], []], step)).toEqual([])
    })

    test("energia desconhecida não vira zero e marca o total", () => {
        const item = (day: number, energy_kwh: number | null) => ({
            start: `2026-01-${day}T03:00:00Z`,
            measurements: { energy_kwh },
        })
        const buckets = energyBuckets(
            [
                {
                    items: [item(10, 1), item(11, null)],
                    field: "energy_kwh",
                    series: 0,
                },
                { items: [item(10, 2)], field: "energy_kwh", series: 0 },
                { items: [item(11, 5)], field: "energy_kwh", series: 1 },
            ],
            2,
        )
        expect(buckets).toMatchObject([
            { values: [3, null], partial: false },
            { values: [null, 5], partial: true },
        ])
        expect(total(buckets, 0)).toEqual({ value: 3, partial: true })
        expect(total([], 0)).toEqual({ value: null, partial: false })
    })

    test("os meses seguem o fuso da instalação", () => {
        const items = ["2026-01-31T03:00:00Z", "2026-02-01T03:00:00Z"].map(
            (start) => ({ start, measurements: { energy_kwh: 1 } }),
        )
        const months = energyBuckets(
            [{ items, field: "energy_kwh", series: 0 }],
            1,
            zone,
        )
        expect(months.map(({ at }) => new Date(at).toISOString())).toEqual([
            "2026-01-01T00:00:00.000Z",
            "2026-02-01T00:00:00.000Z",
        ])
    })

    test("períodos sem dados continuam no eixo", () => {
        const period = (first: string, last: string) => ({
            first,
            last,
            from: startOf(first, zone),
            to: startOf(last, zone) + 86_400_000,
        })
        const day = period("2026-01-15", "2026-01-15")
        const known = { at: day.from + 3_600_000, values: [2], partial: false }
        const hours = fillBuckets([known], day, "hour", zone)
        expect(hours).toHaveLength(24)
        expect(hours[0]).toMatchObject({ at: day.from, values: [null] })
        expect(hours[1]).toBe(known)
        expect(
            fillBuckets([], period("2026-01-28", "2026-02-03"), "day", zone),
        ).toHaveLength(7)
        const year = period("2025-04-01", "2026-03-10")
        const months = fillBuckets([], year, "month", zone)
        expect(months).toHaveLength(12)
        expect(new Date(months[11]?.at ?? 0).toISOString()).toBe(
            "2026-03-01T00:00:00.000Z",
        )
    })

    test("o pico ignora o que não se sabe", () => {
        const points = [1, null, 3].map((value, at) => ({ at, value }))
        expect(extreme(points, "max")).toEqual({ at: 2, value: 3 })
        expect(extreme([{ at: 0, value: null }], "max")).toBeNull()
    })
})

test("as marcas do eixo cabem na largura e seguem o fuso", () => {
    const from = startOf("2026-01-15", zone)
    const day = timeTicks(from, from + 86_400_000, zone, 300)
    expect(day.map(({ label }) => label)).toEqual([
        "00:00",
        "06:00",
        "12:00",
        "18:00",
    ])
    const month = timeTicks(from, from + 30 * 86_400_000, zone, 300)
    expect(month.map(({ label }) => label)).toEqual([
        "15/01",
        "22/01",
        "29/01",
        "05/02",
        "12/02",
    ])
})
