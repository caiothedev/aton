import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { setTimeout as sleep } from "node:timers/promises"
import { rootCertificates } from "node:tls"
import { inspect, promisify } from "node:util"
import mqtt, { type MqttClient } from "mqtt"
import pg from "pg"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { DeviceRegistry } from "../../scripts/lib/devices.mjs"
import { runOnce, simulate } from "../../scripts/lib/simulate.mjs"
import { currentStack } from "../../scripts/lib/stack.mjs"

const run = promisify(execFile)
const { read: env, metrics, target, registryOptions, database } = currentStack()
const registry = new DeviceRegistry(registryOptions)

async function compose(...args: string[]): Promise<string> {
    const { stdout } = await run(
        "docker",
        ["compose", ...target.compose, ...args],
        { cwd: target.cwd, env: target.env, maxBuffer: 64 * 1024 * 1024 },
    )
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

const PAYLOADS = {
    battery: {
        soc_percent: 78.5,
        soh_percent: 97.2,
        voltage_v: 51.2,
        current_a: 12.4,
        temperature_c: 29.8,
        power_kw: 0.635,
    },
    grid: {
        power_kw: 1.2,
        energy_imported_total_kwh: 10,
        energy_exported_total_kwh: 5,
        voltage_v: 220,
        frequency_hz: 60,
    },
    load: { power_kw: 1.2, energy_total_kwh: 10 },
    solar: {
        irradiance_w_m2: 500,
        ambient_temperature_c: 25,
        module_temperature_c: 40,
        power_kw: 2,
        energy_total_kwh: 10,
    },
}

function reading(overrides: Partial<DeviceMessage> = {}): DeviceMessage {
    return {
        event_id: randomUUID(),
        event_type: "telemetry.battery.reading",
        schema_version: 1,
        occurred_at: new Date().toISOString(),
        sequence: 1,
        correlation_id: `it-${randomUUID()}`,
        payload: { ...PAYLOADS.battery },
        ...overrides,
    }
}

const newOrganization = () => `org_${randomUUID().slice(0, 8)}`
const deviceOf = (
    organization: string,
    asset = "battery_001",
    site = "site_001",
) => `${organization}/${site}/${asset}`
const topicOf = (device: string) => `aton/v1/${device}/telemetry`

/** MQTT 5 informa ao cliente quando o broker recusa uma publicação. */
async function connect(
    username?: string,
    password?: string,
): Promise<MqttClient> {
    const client = await mqtt.connectAsync(
        `mqtts://127.0.0.1:${env("MQTT_PORT")}`,
        { protocolVersion: 5, username, password, reconnectPeriod: 0 },
    )
    // As conexões caem quando o teste reinicia o broker.
    client.on("error", () => {})
    return client
}

let db: pg.Pool
const connections = new Map<string, Promise<MqttClient>>()

/**
 * Conexão do próprio equipamento, criada e cadastrada no primeiro uso. Tenta de novo,
 * como um equipamento faria: depois de uma queda do banco, o EMQX pode recusar
 * conexões por mais alguns segundos.
 */
function connection(device: string): Promise<MqttClient> {
    let client = connections.get(device)
    if (!client) {
        client = registry.provision([device]).then((credentials) =>
            eventually(
                () => connect(device, credentials[device]),
                () => true,
            ),
        )
        connections.set(device, client)
    }
    return client
}

async function publishAs(device: string, message: unknown): Promise<void> {
    const client = await connection(device)
    await client.publishAsync(topicOf(device), JSON.stringify(message), {
        qos: 1,
    })
}

const publish = (organization: string, message: unknown) =>
    publishAs(deviceOf(organization), message)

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
    const kind = asset.split("_")[0] as keyof typeof PAYLOADS
    const marker = reading({
        correlation_id: MARKER,
        event_type: `telemetry.${kind}.reading`,
        payload: PAYLOADS[kind],
    })
    await publishAs(deviceOf(organization, asset, site), marker)
    await eventually(
        () =>
            db.query(`SELECT 1 FROM ${kind}_readings WHERE event_id = $1`, [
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
    db = new pg.Pool(database)
    // Conexões ociosas caem quando o teste reinicia o banco.
    db.on("error", () => {})
})

afterAll(async () => {
    for (const client of connections.values())
        await client.then((c) => c.endAsync()).catch(() => {})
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

    test("uma leitura de um tipo diferente do cadastrado é recusada e vira alerta", async () => {
        const organization = newOrganization()
        const device = deviceOf(organization, "solar_001")
        await publishAs(device, reading())
        await drain(organization, "solar_001")
        expect(await storedIds(organization)).toEqual([])
        expect(await consume("telemetry.rejected")).toMatch(
            new RegExp(`type_mismatch.*${organization}`),
        )
        await eventually(
            () =>
                db.query(
                    "SELECT details FROM alerts WHERE organization_id = $1 AND rule = 'invalid_readings'",
                    [organization],
                ),
            ({ rows }) => rows[0]?.details.reason === "type_mismatch",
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

describe("conexões cifradas", () => {
    /** O erro de uma conexão que não pode abrir. */
    const failure = (attempt: Promise<{ end: () => unknown }>) =>
        attempt.then(
            (client) => {
                client.end()
                return "conectou"
            },
            (error: Error) => String(error),
        )

    test("o MQTT não atende sem TLS nem com outra autoridade", async () => {
        const address = `127.0.0.1:${env("MQTT_PORT")}`
        const options = { reconnectPeriod: 0, connectTimeout: 3_000 }
        expect(
            await failure(mqtt.connectAsync(`mqtt://${address}`, options)),
        ).not.toBe("conectou")
        // Só as autoridades públicas, que não assinaram este certificado.
        expect(
            await failure(
                mqtt.connectAsync(`mqtts://${address}`, {
                    ...options,
                    ca: [...rootCertificates],
                }),
            ),
        ).toMatch(/certificate/)
    })

    test("o banco recusa uma conexão sem TLS", async () => {
        const client = new pg.Client({ ...database, ssl: false })
        await expect(client.connect()).rejects.toThrow(/no encryption/)
    })

    test("o Redpanda não atende sem TLS", async () => {
        const plain = compose(
            ...[
                "exec",
                "-T",
                "-e",
                "RPK_TLS_ENABLED=false",
                "-e",
                "RPK_TLS_CA=",
            ],
            ...[
                "redpanda",
                "rpk",
                "topic",
                "list",
                "-X",
                "brokers=redpanda:9092",
            ],
            ...["--config", "/dev/null"],
        )
        await expect(plain).rejects.toThrow()
    })

    test("as métricas pedem o token; as verificações, não", async () => {
        for (const port of [
            "INGESTION_HTTP_PORT",
            "PROCESSOR_HTTP_PORT",
            "API_OPS_PORT",
        ]) {
            const base = `http://127.0.0.1:${env(port)}`
            expect((await fetch(`${base}/metrics`)).status, port).toBe(401)
            expect((await fetch(`${base}/healthz`)).status, port).toBe(200)
            expect(await metrics(port), port).toContain("aton_")
        }
    })

    test("a chave da API no EMQX só alcança as conexões", async () => {
        const status = async (path: string) =>
            (
                await fetch(
                    `https://127.0.0.1:${env("EMQX_DASHBOARD_PORT")}/api/v5/${path}`,
                    {
                        headers: {
                            authorization: `Basic ${btoa(`aton-api:${env("EMQX_API_PASSWORD")}`)}`,
                        },
                    },
                )
            ).status
        const open = await fetch(
            `https://127.0.0.1:${env("EMQX_DASHBOARD_PORT")}/api/v5/prometheus/stats`,
        )
        expect(open.status).toBe(401)
        expect(await status("clients")).toBe(200)
        for (const path of ["authentication", "configs", "listeners"])
            expect(await status(path), path).toBe(403)
    })
})

describe("identidade dos equipamentos", () => {
    test("credencial inválida, ausente ou de outro equipamento é recusada", async () => {
        const [first, second] = [
            deviceOf(newOrganization()),
            deviceOf(newOrganization()),
        ]
        const credentials = await registry.provision([first, second])
        await expect(connect(first, "errada")).rejects.toThrow()
        await expect(connect(first, credentials[second])).rejects.toThrow()
        await expect(connect()).rejects.toThrow()
    })

    test("um equipamento só publica no próprio tópico", async () => {
        const organization = newOrganization()
        const device = deviceOf(organization)
        const client = await connection(device)
        const attempt = (topic: string) =>
            client.publishAsync(topic, JSON.stringify(reading()), { qos: 1 })
        await attempt(topicOf(device))
        for (const topic of [
            topicOf(deviceOf(newOrganization())),
            topicOf(deviceOf(organization, "solar_001")),
            topicOf(deviceOf(organization, "battery_001", "site_002")),
            `${topicOf(device)}/extra`,
            "aton/v1/comando",
        ])
            await expect(attempt(topic), topic).rejects.toThrow(
                /not authorized/i,
            )
    })

    test("um equipamento não lê a telemetria", async () => {
        const device = deviceOf(newOrganization())
        const client = await connection(device)
        for (const topic of ["aton/v1/+/+/+/telemetry", "#", topicOf(device)])
            await expect(client.subscribeAsync(topic), topic).rejects.toThrow()
    })

    test("um equipamento não toma a sessão da ingestão usando o ID dela", async () => {
        const organization = newOrganization()
        const device = deviceOf(organization)
        const credentials = await registry.provision([device])
        for (const clientId of ["ingestion", "telemetry-ingestion"]) {
            const client = await mqtt.connectAsync(
                `mqtts://127.0.0.1:${env("MQTT_PORT")}`,
                {
                    clientId,
                    username: device,
                    password: credentials[device],
                    reconnectPeriod: 0,
                },
            )
            await client.endAsync()
        }
        const logs = await compose(
            "logs",
            "--no-log-prefix",
            "telemetry-ingestion",
        )
        expect(logs).not.toContain("mqtt connection lost")
        await drain(organization)
    })

    test("trocar a senha ou revogar derruba a conexão e invalida a credencial", async () => {
        const device = deviceOf(newOrganization())
        const old = (await registry.provision([device]))[device]
        const before = await connect(device, old)
        const dropped = once(before, "close")
        const renewed = await registry.rotate(device)
        await dropped
        await expect(connect(device, old)).rejects.toThrow()

        const after = await connect(device, renewed)
        const revoked = once(after, "close")
        await registry.revoke(device)
        await revoked
        await expect(connect(device, renewed)).rejects.toThrow()
        await expect(registry.provision([device])).rejects.toThrow(/revogado/)
    })
})

describe("replay da DLQ", () => {
    test("recupera o que hoje é válido, uma vez, e mantém o resto", async () => {
        const organization = newOrganization()
        const produce = (value: string) =>
            compose(
                ...["exec", "-T", "redpanda", "sh", "-c"],
                `printf '%s\\n' '${value}' | rpk topic produce dead-letter.telemetry`,
            )
        const now = new Date().toISOString()
        const event = {
            ...reading(),
            ingested_at: now,
            organization_id: organization,
            site_id: "site_001",
            asset_id: "battery_001",
            source: {
                protocol: "mqtt",
                topic: topicOf(deviceOf(organization)),
            },
        }
        await produce(JSON.stringify(event))
        await produce(`lixo-${randomUUID()}`)

        const replay = async (...args: string[]) => {
            const output = await runOnce(target, "dlq-replay", args)
            return JSON.parse(output.trim().split("\n").at(-1) ?? "{}")
        }
        // Outros testes também deixam registros inválidos na DLQ.
        const report = await replay()
        expect(report).toMatchObject({ applied: false, recoverable: 1 })
        expect(report.still_invalid).toBeGreaterThanOrEqual(1)
        expect(await storedIds(organization)).toEqual([])

        expect(await replay("-apply")).toMatchObject({ recoverable: 1 })
        await eventually(
            () => storedIds(organization),
            (ids) => ids.length === 1,
        )
        expect(await replay("-apply")).toMatchObject({
            recoverable: 0,
            still_invalid: 0,
        })
        // Refazer do início republica, e o banco absorve a duplicata.
        expect(await replay("-apply", "-from-start")).toMatchObject({
            recoverable: 1,
        })
        await drain(organization)
        expect(await storedIds(organization)).toEqual([event.event_id])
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
    const args = (scenario: string, organization: string) => [
        ...["--scenario", `scenarios/${scenario}.json`],
        ...["--organization", organization],
    ]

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
            const output = await runOnce(target, "simulator", [
                ...args(scenario, organization),
                ...["--output", "stdout"],
            ])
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

            await simulate(target, registry, args(scenario, organization))
            await eventually(
                () => storedByAsset(organization),
                (stored) => Object.values(stored).flat().length >= total,
            )
            // Repetir a simulação é um reenvio: não muda nada no banco.
            await simulate(target, registry, args(scenario, organization))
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

    test("com o banco parado, o lag aparece na métrica e depois zera", async () => {
        const lag = async () => {
            const match = /^aton_processor_consumer_lag (\S+)$/m.exec(
                await metrics("PROCESSOR_HTTP_PORT"),
            )
            return Number(match?.[1])
        }
        const organization = newOrganization()
        // Conecta antes: uma conexão nova depende do banco.
        await connection(deviceOf(organization))
        await compose("pause", "timescaledb")
        try {
            for (let n = 0; n < 50; n++) await publish(organization, reading())
            await eventually(lag, (value) => value >= 50)
        } finally {
            await compose("unpause", "timescaledb")
        }
        await eventually(lag, (value) => value === 0)
        expect(await storedIds(organization)).toHaveLength(50)
    })

    test("banco reiniciado: o consumer espera e continua", () =>
        publishDuring(async () => {
            await compose("restart", "timescaledb")
        }))

    test("Redpanda reiniciado: a ingestão espera e continua", () =>
        publishDuring(async () => {
            await compose("restart", "redpanda")
        }))

    test("uma réplica do processador divide as partições", async () => {
        const replica = "telemetry-processor-replica"
        await compose("up", "-d", "--wait", "--no-deps", replica)
        try {
            await eventually(
                () =>
                    compose(
                        ...["exec", "-T", "redpanda"],
                        ...["rpk", "group", "describe", GROUP],
                    ),
                (output) => /MEMBERS\s+2\b/.test(output),
            )
            const organization = newOrganization()
            await Promise.all(
                Array.from({ length: 12 }, (_, n) =>
                    publishAs(
                        deviceOf(organization, `battery_${n}`),
                        reading(),
                    ),
                ),
            )
            await eventually(
                () => storedIds(organization),
                (ids) => ids.length === 12,
            )
        } finally {
            await compose("rm", "-f", "-s", replica)
        }
    })

    test("banco parado: quem está conectado continua, e novas conexões voltam depois", async () => {
        const [connected, newcomer] = [
            deviceOf(newOrganization()),
            deviceOf(newOrganization()),
        ]
        await connection(connected)
        const credentials = await registry.provision([newcomer])
        const message = reading()
        await compose("stop", "timescaledb")
        try {
            await publishAs(connected, message)
            await expect(
                connect(newcomer, credentials[newcomer]),
            ).rejects.toThrow(/not authorized/i)
        } finally {
            await compose("start", "timescaledb")
        }
        const client = await eventually(
            () => connect(newcomer, credentials[newcomer]),
            () => true,
        )
        await client.endAsync()
        const [organization = ""] = connected.split("/")
        await eventually(
            () => storedIds(organization),
            (ids) => ids.includes(message.event_id),
        )
    })

    // Por último: reiniciar o broker derruba as conexões dos outros testes.
    const ingestionReady = () =>
        eventually(
            () =>
                fetch(`http://127.0.0.1:${env("INGESTION_HTTP_PORT")}/readyz`),
            (response) => response.ok,
        )

    async function delivers(device: string, password?: string): Promise<void> {
        const client = await connect(device, password)
        const message = reading()
        await client.publishAsync(topicOf(device), JSON.stringify(message), {
            qos: 1,
        })
        await client.endAsync()
        const [organization = ""] = device.split("/")
        await eventually(
            () => storedIds(organization),
            (ids) => ids.includes(message.event_id),
        )
    }

    test("EMQX reiniciado: cadastros e revogações recentes são mantidos", async () => {
        const [kept, revoked] = [
            deviceOf(newOrganization()),
            deviceOf(newOrganization()),
        ]
        const credentials = await registry.provision([kept, revoked])
        await registry.revoke(revoked)
        await compose("restart", "emqx")
        await ingestionReady()
        await delivers(kept, credentials[kept])
        await expect(connect(revoked, credentials[revoked])).rejects.toThrow(
            /not authorized/i,
        )
    })

    test("EMQX recriado: cadastros e revogações continuam valendo", async () => {
        const [kept, revoked] = [
            deviceOf(newOrganization()),
            deviceOf(newOrganization()),
        ]
        const credentials = await registry.provision([kept, revoked])
        await registry.revoke(revoked)
        await compose("rm", "-f", "-s", "-v", "emqx")
        await compose("up", "-d", "--wait", "--no-deps", "emqx")
        await ingestionReady()
        await delivers(kept, credentials[kept])
        await expect(connect(revoked, credentials[revoked])).rejects.toThrow(
            /not authorized/i,
        )
    })
})
