import type { Alert, AssetState } from "@aton/api/schemas"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SiteFeed, type Source } from "@/_lib/monitoring/feed.ts"

class FakeSource implements Source {
    static all: FakeSource[] = []
    readyState = 1
    closed = false
    #listeners = new Map<string, (event: { data?: string }) => void>()
    constructor() {
        FakeSource.all.push(this)
    }
    addEventListener(
        type: string,
        listener: (event: { data?: string }) => void,
    ) {
        this.#listeners.set(type, listener)
    }
    close() {
        this.closed = true
    }
    emit(type: string, data?: object) {
        this.#listeners.get(type)?.(data ? { data: JSON.stringify(data) } : {})
    }
}
const last = () => FakeSource.all.at(-1) as FakeSource
const state = (soc: number) =>
    ({ asset_id: "b", measurements: { soc_percent: soc } }) as AssetState
const alert = (id: string) => ({ id }) as Alert

beforeEach(() => {
    vi.useFakeTimers({ now: 0 })
    FakeSource.all = []
})
afterEach(() => vi.useRealTimers())

function start(refused = async () => false) {
    const feed = new SiteFeed({
        states: [state(1)],
        connect: () => new FakeSource(),
        refused,
        now: Date.now,
    })
    feed.start()
    last().emit("open")
    return feed
}

test("o retrato substitui tudo de uma vez, e depois chegam só as mudanças", () => {
    const feed = start()
    last().emit("state", state(2))
    last().emit("alert", alert("a"))
    // Um retrato pela metade não aparece.
    expect(feed.snapshot()).toMatchObject({
        states: [state(1)],
        alerts: undefined,
        connection: "connecting",
    })
    last().emit("ready")
    expect(feed.snapshot()).toMatchObject({
        states: [state(2)],
        alerts: [alert("a")],
        connection: "live",
    })
    last().emit("state", state(3))
    expect(feed.snapshot().states).toEqual([state(3)])
})

test("uma reconexão rápida não assusta, e o que sumiu nela não fica", () => {
    const feed = start()
    last().emit("alert", alert("a"))
    last().emit("ready")
    last().readyState = 0
    last().emit("error")
    vi.advanceTimersByTime(3_000)
    last().emit("open")
    expect(feed.snapshot().alerts).toEqual([alert("a")])
    last().emit("ready")
    vi.advanceTimersByTime(10_000)
    expect(feed.snapshot()).toMatchObject({ alerts: [], connection: "live" })
    expect(FakeSource.all).toHaveLength(1)
})

test("sem notícia por 25 segundos, abre outra conexão e avisa", () => {
    const feed = start()
    last().emit("ready")
    vi.advanceTimersByTime(20_000)
    last().emit("ping")
    vi.advanceTimersByTime(20_000)
    expect(FakeSource.all).toHaveLength(1)
    vi.advanceTimersByTime(6_000)
    const [old] = FakeSource.all
    expect(old?.closed).toBe(true)
    expect(FakeSource.all).toHaveLength(2)
    vi.advanceTimersByTime(5_000)
    expect(feed.snapshot()).toMatchObject({
        connection: "lost",
        heardAt: 20_000,
    })
    // A conexão abandonada não fala mais.
    old?.emit("state", state(9))
    expect(feed.snapshot().states).not.toContainEqual(state(9))
    last().emit("open")
    last().emit("ready")
    expect(feed.snapshot().connection).toBe("live")
})

test("recusada, insiste cada vez mais devagar, salvo se não adiantar", async () => {
    let final = false
    start(async () => final)
    const refuse = async () => {
        last().readyState = 2
        last().emit("error")
        await vi.advanceTimersByTimeAsync(0)
    }
    await refuse()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(FakeSource.all).toHaveLength(2)
    await refuse()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(FakeSource.all).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(FakeSource.all).toHaveLength(3)
    final = true
    await refuse()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(FakeSource.all).toHaveLength(3)
})

test("parada, não reconecta", async () => {
    const feed = start()
    last().emit("ready")
    feed.stop()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(FakeSource.all).toHaveLength(1)
    expect(last().closed).toBe(true)
    expect(feed.snapshot().connection).toBe("live")
})
