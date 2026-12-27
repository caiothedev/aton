import { execFile } from "node:child_process"
import { promisify } from "node:util"
import pg from "pg"
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { battery, device, publish } from "./equipment.js"
import { signIn, type Person } from "./people.js"

const run = promisify(execFile)
const { target, database } = currentStack()
const compose = (...args: string[]) =>
    run("docker", ["compose", ...target.compose, ...args], {
        cwd: target.cwd,
        env: target.env,
    })

let ana: Person
let bruno: Person
let db: pg.Pool

beforeAll(async () => {
    ;[ana, bruno] = await Promise.all([signIn("ana"), signIn("bruno")])
    db = new pg.Pool(database)
    db.on("error", () => {})
})
afterAll(() => db.end())

interface Received {
    event: string
    data: any
}

const controllers: AbortController[] = []
afterEach(() => {
    for (const controller of controllers.splice(0)) controller.abort()
})

/** Abre a conexão e acumula os eventos em segundo plano. */
async function follow(person: Person, site: string) {
    const controller = new AbortController()
    controllers.push(controller)
    const response = await person.open(`${site}/stream`, controller.signal)
    const events: Received[] = []
    const stream = { status: response.status, events, ended: false }
    void (async () => {
        const decoder = new TextDecoder()
        let text = ""
        try {
            for await (const chunk of response.body ?? []) {
                text += decoder.decode(chunk, { stream: true })
                const parts = text.split("\n\n")
                text = parts.pop() ?? ""
                for (const part of parts) {
                    const [, event = "", data = "{}"] =
                        /^event: (.+)\ndata: (.+)$/.exec(part) ?? []
                    if (event) events.push({ event, data: JSON.parse(data) })
                }
            }
        } catch {
            // O teste ou o servidor encerrou a conexão.
        }
        stream.ended = true
    })()
    return stream
}

/** Espera um evento que atenda à condição e o devolve. */
async function received(
    { events }: { events: Received[] },
    accept: (event: Received) => boolean,
    timeout = 15_000,
): Promise<Received> {
    await expect.poll(() => events.some(accept), { timeout }).toBe(true)
    return events.find(accept) as Received
}

const soc = (value: number) => (item: Received) =>
    item.event === "state" && item.data.measurements?.soc_percent === value

describe("tempo real", () => {
    test("começa com o estado completo e segue com as mudanças", async () => {
        const source = await device("battery_001")
        await publish(db, source, battery(Date.now() - 2_000, 40))
        const stream = await follow(ana, source.site)
        await received(stream, ({ event }) => event === "ready")
        expect(stream.events.map(({ event }) => event)).toEqual([
            "state",
            "ready",
        ])
        const { body } = await ana.call("GET", `${source.path}/state`)
        expect(stream.events[0]?.data).toEqual(body)

        // Menos que a releitura periódica: é o aviso do banco que está valendo.
        await publish(db, source, battery(Date.now(), 41))
        await received(stream, soc(41), 5_000)

        // Uma leitura atrasada não muda o estado, então não é enviada.
        await publish(db, source, battery(Date.now() - 60_000, 10))
        await publish(db, source, battery(Date.now(), 42))
        await received(stream, soc(42), 5_000)
        expect(stream.events.some(soc(10))).toBe(false)
        // Sem mudança, o servidor ainda dá sinal de vida.
        await received(stream, ({ event }) => event === "ping")
    })

    test("o estado passa a atrasado sozinho, e o alerta é acompanhado até o fim", async () => {
        const source = await device("battery_001")
        await ana.call("PATCH", source.path, { stale_after_seconds: 3 })
        const stream = await follow(ana, source.site)
        await publish(db, source, battery(Date.now(), 50))
        await received(
            stream,
            ({ event, data }) => event === "state" && data.status === "stale",
            20_000,
        )
        const status = (value: string) => (item: Received) =>
            item.event === "alert" && item.data.status === value
        const { data } = await received(stream, status("open"))
        expect(data.rule).toBe("communication_lost")
        await ana.call(
            "PUT",
            `/organizations/${source.organization}/alerts/${data.id}/acknowledgement`,
        )
        await received(stream, status("acknowledged"), 5_000)
        await ana.call("PATCH", source.path, { stale_after_seconds: 3600 })
        const resolved = await received(stream, status("resolved"))
        const { body } = await ana.call(
            "GET",
            `/organizations/${source.organization}/alerts/${data.id}`,
        )
        expect(resolved.data).toEqual(body)
    })

    test("quem é de fora não conecta, e quem sai deixa de receber", async () => {
        const source = await device("battery_001")
        expect((await follow(bruno, source.site)).status).toBe(404)
        const member = `/organizations/${source.organization}/members/${bruno.id}`
        await ana.call("PUT", member, { role: "viewer" })
        const stream = await follow(bruno, source.site)
        await received(stream, ({ event }) => event === "ready")

        await ana.call("DELETE", member)
        await publish(db, source, battery(Date.now(), 77))
        await expect.poll(() => stream.ended, { timeout: 5_000 }).toBe(true)
        expect(stream.events.some(soc(77))).toBe(false)
    })

    test("depois de o banco reiniciar, os avisos voltam", async () => {
        const source = await device("battery_001")
        await compose("restart", "timescaledb")
        // A conexão pode ser recusada enquanto o banco volta; o cliente insiste.
        let stream = await follow(ana, source.site)
        await expect
            .poll(
                async () => {
                    if (stream.status !== 200)
                        stream = await follow(ana, source.site)
                    return stream.status
                },
                { timeout: 20_000, interval: 500 },
            )
            .toBe(200)
        await publish(db, source, battery(Date.now(), 60))
        await received(stream, soc(60), 5_000)
    })
})
