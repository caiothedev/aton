import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { inspect, promisify } from "node:util"
import mqtt, { type MqttClient } from "mqtt"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, test } from "vitest"

const run = promisify(execFile)
const root = fileURLToPath(new URL("../..", import.meta.url))

function env(name: string): string {
    const value = process.env[name]
    if (!value)
        throw new Error(
            `${name} não definida; use npm run test:integration na raiz`,
        )
    return value
}

async function compose(...args: string[]): Promise<string> {
    const base = [
        "compose",
        "-p",
        "aton-test",
        "--env-file",
        env("ATON_TEST_ENV_FILE"),
    ]
    const { stdout } = await run("docker", [...base, ...args], {
        cwd: root,
        maxBuffer: 64 * 1024 * 1024,
    })
    return stdout
}

async function eventually<T>(
    read: () => Promise<T>,
    accept: (value: T) => boolean,
    timeoutMs = 45_000,
): Promise<T> {
    const deadline = Date.now() + timeoutMs
    let last: unknown
    while (Date.now() < deadline) {
        try {
            const value = await read()
            if (accept(value)) return value
            last = value
        } catch (error) {
            last = error
        }
        await sleep(250)
    }
    throw new Error(
        `condição não atingida; último valor: ${inspect(last).slice(0, 500)}`,
    )
}

interface DeviceMessage {
    event_id: string
    event_type: string
    schema_version: number
    occurred_at: string
    sequence: number
    correlation_id: string
    payload: Record<string, number>
}

function reading(overrides: Partial<DeviceMessage> = {}): DeviceMessage {
    return {
        event_id: randomUUID(),
        event_type: "telemetry.battery.reading",
        schema_version: 1,
        occurred_at: new Date().toISOString(),
        sequence: 1,
        correlation_id: `it-${randomUUID()}`,
        payload: {
            soc_percent: 78.5,
            soh_percent: 97.2,
            voltage_v: 51.2,
            current_a: 12.4,
            temperature_c: 29.8,
            power_kw: 0.635,
        },
        ...overrides,
    }
}

const newOrganization = () => `org_${randomUUID().slice(0, 8)}`
const topicOf = (
    organization: string,
    asset = "battery_001",
    site = "site_001",
) => `aton/v1/${organization}/${site}/${asset}/telemetry`

function connect(username: string, password: string): Promise<MqttClient> {
    return mqtt.connectAsync(`mqtt://127.0.0.1:${env("MQTT_PORT")}`, {
        username,
        password,
        reconnectPeriod: 0,
    })
}

let db: pg.Pool
let device: MqttClient

const publish = (organization: string, message: unknown) =>
    device.publishAsync(topicOf(organization), JSON.stringify(message), {
        qos: 1,
    })

async function storedIds(
    organization: string,
    table = "battery_readings",
): Promise<string[]> {
    const { rows } = await db.query<{ event_id: string }>(
        `SELECT event_id FROM ${table} WHERE organization_id = $1 AND correlation_id <> $2 ORDER BY occurred_at, sequence`,
        [organization, MARKER],
    )
    return rows.map((row) => row.event_id)
}

const MARKER = "drain"
const GROUP = "telemetry-processor"

/**
 * Espera o processamento de tudo o que já foi enviado por um equipamento. A
 * ordem só vale dentro da partição, então o marcador usa o tópico dele.
 */
async function drain(
    organization: string,
    asset = "battery_001",
    site = "site_001",
): Promise<void> {
    const marker = reading({ correlation_id: MARKER })
    await device.publishAsync(
        topicOf(organization, asset, site),
        JSON.stringify(marker),
        { qos: 1 },
    )
    await eventually(
        () =>
            db.query("SELECT 1 FROM battery_readings WHERE event_id = $1", [
                marker.event_id,
            ]),
        ({ rowCount }) => rowCount === 1,
    )
}

const consume = (topic: string) =>
    compose(
        "exec",
        "-T",
        "redpanda",
        "rpk",
        "topic",
        "consume",
        topic,
        "-o",
        ":end",
    )

beforeAll(async () => {
    db = new pg.Pool({
        host: "127.0.0.1",
        port: Number(env("POSTGRES_PORT")),
        user: "aton",
        password: env("POSTGRES_ADMIN_PASSWORD"),
        database: "aton",
    })
    // Conexões ociosas caem quando o teste reinicia o banco.
    db.on("error", () => {})
    device = await connect("simulator", env("MQTT_SIMULATOR_PASSWORD"))
})

afterAll(async () => {
    await device?.endAsync()
    await db?.end()
})

describe.concurrent("fluxo", () => {
    test("uma leitura chega ao banco e é rastreável nos logs dos dois serviços", async () => {
        const organization = newOrganization()
        const message = reading()
        await publish(organization, message)
        await eventually(
            () => storedIds(organization),
            (ids) => ids.length === 1,
        )

        const { rows } = await db.query(
            "SELECT * FROM battery_readings WHERE organization_id = $1",
            [organization],
        )
        expect(rows[0]).toMatchObject({
            event_id: message.event_id,
            site_id: "site_001",
            asset_id: "battery_001",
            correlation_id: message.correlation_id,
            sequence: "1",
            ...message.payload,
        })
        expect(rows[0].occurred_at.toISOString()).toBe(message.occurred_at)

        for (const service of ["telemetry-ingestion", "telemetry-processor"]) {
            const logs = await compose("logs", "--no-log-prefix", service)
            const line = logs
                .split("\n")
                .find((entry) => entry.includes(message.event_id))
            expect(JSON.parse(line ?? "{}")).toMatchObject({
                service,
                correlation_id: message.correlation_id,
            })
        }
    })

    test("reenvios são gravados uma única vez", async () => {
        const organization = newOrganization()
        const message = reading()
        for (let i = 0; i < 5; i++) await publish(organization, message)
        await drain(organization)
        expect(await storedIds(organization)).toEqual([message.event_id])
    })

    test("uma organização não bloqueia o evento de outra ao reutilizar o event_id", async () => {
        const [first, second] = [newOrganization(), newOrganization()]
        const message = reading()
        await publish(first, message)
        await publish(second, message)
        await Promise.all([drain(first), drain(second)])
        expect(await storedIds(first)).toEqual([message.event_id])
        expect(await storedIds(second)).toEqual([message.event_id])
    })

    test("leituras atrasadas e fora de ordem são aceitas", async () => {
        const organization = newOrganization()
        const base = Date.now() - 3 * 24 * 3600 * 1000
        const messages = [0, 1, 2].map((n) =>
            reading({
                sequence: n,
                occurred_at: new Date(base + n * 1000).toISOString(),
            }),
        )
        for (const message of messages.toReversed())
            await publish(organization, message)
        await drain(organization)
        expect(await storedIds(organization)).toEqual(
            messages.map((m) => m.event_id),
        )
    })

    test("uma mensagem inválida vai para telemetry.rejected com o motivo", async () => {
        const organization = newOrganization()
        const message = reading()
        message.payload.soc_percent = 178.5
        await publish(organization, message)
        await drain(organization)
        expect(await storedIds(organization)).toEqual([])
        expect(await consume("telemetry.rejected")).toMatch(
            new RegExp(`contract_violation.*${organization}`),
        )
    })

    test("um registro ilegível vai para a DLQ sem travar o consumer", async () => {
        const marker = `lixo-${randomUUID()}`
        await compose(
            ...["exec", "-T", "redpanda", "sh", "-c"],
            `echo '${marker}' | rpk topic produce telemetry.validated`,
        )
        await eventually(
            () => consume("dead-letter.telemetry"),
            (output) => output.includes(marker),
        )
        // Sem lag em nenhuma partição: o registro ruim não travou a dele.
        await eventually(
            () =>
                compose(
                    "exec",
                    "-T",
                    "redpanda",
                    "rpk",
                    "group",
                    "describe",
                    GROUP,
                ),
            (output) => /TOTAL-LAG\s+0\b/.test(output),
        )
    })
})

describe("autorização MQTT", () => {
    test("credencial inválida ou ausente é recusada", async () => {
        await expect(connect("simulator", "errada")).rejects.toThrow()
        await expect(
            mqtt.connectAsync(`mqtt://127.0.0.1:${env("MQTT_PORT")}`, {
                reconnectPeriod: 0,
            }),
        ).rejects.toThrow()
    })

    test("o dispositivo não lê a telemetria", async () => {
        const client = await connect(
            "simulator",
            env("MQTT_SIMULATOR_PASSWORD"),
        )
        try {
            await expect(
                client.subscribeAsync("aton/v1/+/+/+/telemetry"),
            ).rejects.toThrow()
            await expect(client.subscribeAsync("#")).rejects.toThrow()
        } finally {
            await client.endAsync()
        }
    })

    test("a credencial da ingestão não publica", async () => {
        const client = await connect(
            "ingestion",
            env("MQTT_INGESTION_PASSWORD"),
        )
        const organization = newOrganization()
        try {
            // MQTT 3.1.1 não informa a recusa ao publicador; vale o efeito.
            await client.publishAsync(
                topicOf(organization),
                JSON.stringify(reading()),
                { qos: 1 },
            )
        } finally {
            await client.endAsync()
        }
        await drain(organization)
        expect(await storedIds(organization)).toEqual([])
    })
})

interface SimulatedMessage {
    topic: string
    message: DeviceMessage
}

const TABLES = {
    battery_001: "battery_readings",
    grid_001: "grid_readings",
    load_001: "load_readings",
    solar_001: "solar_readings",
}

describe.concurrent("simulação de 24 h", () => {
    const simulate = (
        scenario: string,
        organization: string,
        ...args: string[]
    ) =>
        compose(
            ...[
                "--profile",
                "simulation",
                "run",
                "--rm",
                "--no-deps",
                "-T",
                "simulator",
            ],
            ...[
                "--scenario",
                `scenarios/${scenario}.json`,
                "--organization",
                organization,
            ],
            ...args,
        )

    async function storedByAsset(organization: string) {
        const entries = Object.entries(TABLES).map(async ([asset, table]) => {
            const ids = await storedIds(organization, table)
            return [asset, ids.toSorted()] as const
        })
        return Object.fromEntries(await Promise.all(entries))
    }

    // O que o simulador diz ter enviado é a referência para o que deve estar no
    // banco: cada leitura válida uma vez, e nenhuma inválida.
    test.each([
        "sunny-day",
        "grid-outage",
        "faulty-sensor",
        "offline-device",
        "unreliable-network",
    ])(
        "%s: o banco contém exatamente as leituras válidas",
        async (scenario) => {
            const organization = newOrganization()
            const site = `site_${scenario.replaceAll("-", "_")}`
            const output = await simulate(
                scenario,
                organization,
                "--output",
                "stdout",
            )
            const sent = output
                .split("\n")
                .filter(Boolean)
                .map((line) => JSON.parse(line) as SimulatedMessage)
            expect(sent.length).toBeGreaterThan(5000)

            const isInvalid = ({ message }: SimulatedMessage) =>
                (message.payload.soc_percent ?? 0) > 100 ||
                (message.event_type === "telemetry.solar.reading" &&
                    (message.payload.power_kw ?? 0) < 0)
            const expected = Object.fromEntries(
                Object.keys(TABLES).map((asset) => {
                    const ids = sent
                        .filter(
                            (m) =>
                                m.topic.includes(`/${asset}/`) && !isInvalid(m),
                        )
                        .map((m) => m.message.event_id)
                    return [asset, [...new Set(ids)].toSorted()]
                }),
            )
            const total = Object.values(expected).flat().length

            await simulate(scenario, organization)
            await eventually(
                () => storedByAsset(organization),
                (stored) => Object.values(stored).flat().length >= total,
            )
            // Repetir a simulação é um reenvio: não muda nada no banco.
            await simulate(scenario, organization)
            await Promise.all(
                Object.keys(TABLES).map((asset) =>
                    drain(organization, asset, site),
                ),
            )
            expect(await storedByAsset(organization)).toEqual(expected)

            const rejected = (await consume("telemetry.rejected"))
                .split("\n")
                .filter((line) => line.includes(`aton/v1/${organization}/`))
            const invalid = new Set(
                sent.filter(isInvalid).map((m) => m.message.event_id),
            )
            expect(
                rejected.filter((line) => line.includes("contract_violation")),
            ).toHaveLength(invalid.size * 2)
        },
    )
})

describe("recuperação", () => {
    async function publishDuring(action: () => Promise<void>): Promise<void> {
        const organization = newOrganization()
        const messages = Array.from({ length: 300 }, (_, n) =>
            reading({
                sequence: n,
                occurred_at: new Date(Date.now() - 1e6 + n).toISOString(),
            }),
        )
        await Promise.all(
            messages.slice(0, 100).map((m) => publish(organization, m)),
        )
        const restarted = action()
        for (const message of messages.slice(100)) {
            await publish(organization, message)
            await sleep(10)
        }
        await restarted
        const expected = messages.map((m) => m.event_id)
        const ids = await eventually(
            () => storedIds(organization),
            (stored) => stored.length >= expected.length,
        )
        expect(ids).toEqual(expected)
    }

    test("consumer encerrado à força: nada se perde nem duplica", () =>
        publishDuring(async () => {
            await compose("kill", "telemetry-processor")
            await sleep(1500)
            await compose("start", "telemetry-processor")
        }))

    test("ingestão encerrada à força: o broker reentrega", () =>
        publishDuring(async () => {
            await compose("kill", "telemetry-ingestion")
            await sleep(1500)
            await compose("start", "telemetry-ingestion")
        }))

    test("banco reiniciado: o consumer espera e continua", () =>
        publishDuring(async () => {
            await compose("restart", "timescaledb")
        }))

    test("Redpanda reiniciado: a ingestão espera e continua", () =>
        publishDuring(async () => {
            await compose("restart", "redpanda")
        }))
})
