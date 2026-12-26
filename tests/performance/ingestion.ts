// Publica leituras a taxas fixas, uma conexão por equipamento, e mede cada etapa
// do pipeline. Para sozinho quando a fila cresce além do limite.
import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { arch, cpus, totalmem, version } from "node:os"
import { setTimeout as sleep } from "node:timers/promises"
import { parseArgs, promisify } from "node:util"
import mqtt, { type MqttClient } from "mqtt"
import pg from "pg"
import { DeviceRegistry } from "../../scripts/lib/devices.mjs"
import { currentStack } from "../../scripts/lib/stack.mjs"

const { values: options } = parseArgs({
    options: {
        devices: { type: "string", default: "500" },
        rates: { type: "string", default: "200,500,1000" },
        seconds: { type: "string", default: "20" },
        "max-lag": { type: "string", default: "10000" },
    },
})
const deviceCount = Number(options.devices)
const rates = options.rates.split(",").map(Number)
const seconds = Number(options.seconds)
const maxLag = Number(options["max-lag"])

const { read: env, registryOptions, database } = currentStack()
const docker = promisify(execFile)
const db = new pg.Pool(database)

type Metrics = Map<string, number>

async function scrape(port: string): Promise<Metrics> {
    const response = await fetch(`http://127.0.0.1:${env(port)}/metrics`)
    const lines = (await response.text()).split("\n")
    return new Map(
        lines
            .filter((line) => line.startsWith("aton_"))
            .map((line) => {
                const space = line.lastIndexOf(" ")
                return [line.slice(0, space), Number(line.slice(space + 1))]
            }),
    )
}

const ingestion = () => scrape("INGESTION_HTTP_PORT")
const processor = () => scrape("PROCESSOR_HTTP_PORT")

/** Soma das séries de uma métrica entre duas leituras. */
function increase(before: Metrics, after: Metrics, name: string): number {
    const total = (metrics: Metrics) =>
        [...metrics]
            .filter(([key]) => key === name || key.startsWith(`${name}{`))
            .reduce((sum, [, value]) => sum + value, 0)
    return total(after) - total(before)
}

/** Percentil interpolado dentro do bucket, como histogram_quantile. */
function histogramQuantile(
    before: Metrics,
    after: Metrics,
    name: string,
    quantile: number,
): number {
    const buckets = [...after]
        .filter(([key]) => key.startsWith(`${name}_bucket`))
        .map(([key, value]) => ({
            limit: Number(
                /le="([^"]+)"/.exec(key)?.[1]?.replace("+Inf", "Infinity"),
            ),
            count: value - (before.get(key) ?? 0),
        }))
        .toSorted((a, b) => a.limit - b.limit)
    const rank = quantile * (buckets.at(-1)?.count ?? 0)
    let previous = { limit: 0, count: 0 }
    for (const bucket of buckets) {
        if (bucket.count >= rank && bucket.count > previous.count) {
            const share =
                (rank - previous.count) / (bucket.count - previous.count)
            return previous.limit + share * (bucket.limit - previous.limit)
        }
        previous = bucket
    }
    return NaN
}

function percentile(sorted: number[], quantile: number): number {
    return sorted[Math.ceil(quantile * sorted.length) - 1] ?? NaN
}

const QUANTILES = [0.5, 0.95, 0.99]
const ms = (value: number) => Math.round(value * 10) / 10

interface Device {
    name: string
    client: MqttClient
    sequence: number
}

async function connectAll(): Promise<Device[]> {
    const names = Array.from(
        { length: deviceCount },
        (_, n) => `org_load/site_${n % 50}/battery_${n}`,
    )
    const credentials = await new DeviceRegistry(registryOptions).provision(
        names,
    )
    const devices: Device[] = []
    const pending = [...names]
    const worker = async () => {
        for (let name = pending.pop(); name; name = pending.pop()) {
            const client = await mqtt.connectAsync(
                `mqtt://127.0.0.1:${env("MQTT_PORT")}`,
                {
                    protocolVersion: 5,
                    username: name,
                    password: credentials[name],
                    reconnectPeriod: 0,
                },
            )
            devices.push({ name, client, sequence: 0 })
        }
    }
    await Promise.all(Array.from({ length: 25 }, worker))
    return devices
}

function message(device: Device, stage: string): string {
    const noise = Math.random()
    return JSON.stringify({
        event_id: randomUUID(),
        event_type: "telemetry.battery.reading",
        schema_version: 1,
        occurred_at: new Date().toISOString(),
        sequence: device.sequence++,
        correlation_id: stage,
        payload: {
            soc_percent: 50 + noise,
            soh_percent: 97.2,
            voltage_v: 51.2,
            current_a: 12.4 + noise,
            temperature_c: 29.8,
            power_kw: 0.635 + noise,
        },
    })
}

async function containerUsage(): Promise<Record<string, string>> {
    const { stdout } = await docker("docker", [
        ...[
            "stats",
            "--no-stream",
            "--format",
            "{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}",
        ],
    ])
    return Object.fromEntries(
        stdout
            .split("\n")
            .filter((line) => line.startsWith("aton-load-"))
            .map((line) => {
                const [name = "", cpu, memory = ""] = line.split("|")
                const service = name.replace(/^aton-load-|-1$/g, "")
                return [service, `${cpu} / ${memory.split(" / ")[0]}`]
            }),
    )
}

async function runStage(devices: Device[], rate: number, duration: number) {
    const stage = `load-${rate}-${randomUUID().slice(0, 8)}`
    const [ingestionBefore, processorBefore] = [
        await ingestion(),
        await processor(),
    ]
    const acknowledgements: number[] = []
    const inFlight = new Set<Promise<void>>()
    let sent = 0
    let failed = 0
    let bytes = 0
    let peakLag = 0
    let aborted = false
    const usage = sleep((duration * 1000) / 2).then(containerUsage)

    const started = performance.now()
    let nextSample = started
    let sampling: Promise<void> = Promise.resolve()
    while (performance.now() - started < duration * 1000 && !aborted) {
        const due = Math.floor((rate * (performance.now() - started)) / 1000)
        for (; sent < due; sent++) {
            const device = devices[sent % devices.length]
            if (!device) throw new Error("nenhum equipamento conectado")
            const body = message(device, stage)
            bytes += body.length
            const sentAt = performance.now()
            const publication = device.client
                .publishAsync(`aton/v1/${device.name}/telemetry`, body, {
                    qos: 1,
                })
                .then(
                    () =>
                        void acknowledgements.push(performance.now() - sentAt),
                )
                .catch(() => void failed++)
                .finally(() => inFlight.delete(publication))
            inFlight.add(publication)
        }
        if (performance.now() >= nextSample) {
            nextSample += 1000
            sampling = processor().then((metrics) => {
                peakLag = Math.max(
                    peakLag,
                    metrics.get("aton_processor_consumer_lag") ?? 0,
                )
                aborted ||= peakLag > maxLag || inFlight.size > maxLag
            })
        }
        await sleep(5)
    }
    const elapsed = (performance.now() - started) / 1000
    await Promise.all([sampling, ...inFlight])

    const stored = async () => {
        const { rows } = await db.query<{ count: number }>(
            "SELECT count(*)::int AS count FROM battery_readings WHERE correlation_id = $1",
            [stage],
        )
        return rows[0]?.count ?? 0
    }
    const drainStarted = performance.now()
    while (
        (await stored()) < sent - failed &&
        performance.now() - drainStarted < 60_000
    )
        await sleep(200)
    const drainSeconds = (performance.now() - drainStarted) / 1000

    const { rows } = await db.query<{ quantiles: number[] }>(
        `SELECT percentile_cont($2::float8[]) WITHIN GROUP (
             ORDER BY extract(epoch FROM persisted_at - ingested_at) * 1000
         ) AS quantiles
         FROM battery_readings WHERE correlation_id = $1`,
        [stage, QUANTILES],
    )
    const [ingestionAfter, processorAfter] = [
        await ingestion(),
        await processor(),
    ]
    acknowledgements.sort((a, b) => a - b)
    return {
        target_per_second: rate,
        published: sent,
        published_per_second: Math.round(sent / elapsed),
        publish_failures: failed,
        stored: await stored(),
        rejected: increase(
            ingestionBefore,
            ingestionAfter,
            "aton_ingestion_messages_rejected_total",
        ),
        duplicates: increase(
            processorBefore,
            processorAfter,
            "aton_processor_events_duplicate_total",
        ),
        dead_letter: increase(
            processorBefore,
            processorAfter,
            "aton_processor_events_dead_letter_total",
        ),
        retries: increase(
            processorBefore,
            processorAfter,
            "aton_processor_retries_total",
        ),
        payload_bytes: Math.round(bytes / sent),
        // p50, p95 e p99, em milissegundos
        puback_ms: QUANTILES.map((q) => ms(percentile(acknowledgements, q))),
        ingestion_ms: QUANTILES.map((q) =>
            ms(
                1000 *
                    histogramQuantile(
                        ingestionBefore,
                        ingestionAfter,
                        "aton_ingestion_latency_seconds",
                        q,
                    ),
            ),
        ),
        ingested_to_persisted_ms: rows[0]?.quantiles?.map(ms),
        peak_consumer_lag: peakLag,
        drain_seconds: ms(drainSeconds),
        aborted,
        usage: await usage,
    }
}

let healthy = true
const devices = await connectAll()
try {
    // Descartado: conexões, caches e criação dos chunks do dia.
    await runStage(devices, 100, 3)
    const stages = []
    for (const rate of rates) {
        console.error(`${rate} mensagens/s por ${seconds} s...`)
        const result = await runStage(devices, rate, seconds)
        stages.push(result)
        if (result.aborted || result.stored !== result.published) {
            healthy = false
            break
        }
    }
    console.log(
        JSON.stringify(
            {
                date: new Date().toISOString(),
                host: {
                    cpu: cpus()[0]?.model.trim(),
                    threads: cpus().length,
                    memory_gb: Math.round(totalmem() / 2 ** 30),
                    os: version(),
                    arch: arch(),
                    docker_resources: (
                        await docker("docker", [
                            "info",
                            "--format",
                            "{{.NCPU}} CPUs, {{.MemTotal}} bytes",
                        ])
                    ).stdout.trim(),
                },
                devices: devices.length,
                seconds_per_stage: seconds,
                stages,
            },
            null,
            2,
        ),
    )
} finally {
    await Promise.all(devices.map(({ client }) => client.endAsync()))
    await db.end()
}
process.exitCode = healthy ? 0 : 1
