import { randomUUID } from "node:crypto"
import mqtt from "mqtt"
import { DeviceRegistry } from "../../scripts/lib/devices.mjs"
import { currentStack } from "../../scripts/lib/stack.mjs"

const { read, registryOptions } = currentStack()

/** Cada largura tem a sua instalação: os testes rodam ao mesmo tempo. */
export const liveSite = (project: string) => `live_${project}`
export const batteryOf = (project: string) =>
    `org_001/${liveSite(project)}/battery_001`

/** Organização de cada largura, para os testes que mudam cadastros. */
export const operations = (project: string) => `org_ops_${project}`
export const monitored = (project: string) =>
    `${operations(project)}/site_ops/battery_002`

/** Organização de cada largura com um dia simulado e o cadastro de que um plano precisa. */
export const planned = (project: string) => `org_plans_${project}`

/** Publica uma leitura como a própria bateria. */
export async function report(
    username: string,
    values: { soc?: number; power?: number; temperature?: number },
    password = new DeviceRegistry(registryOptions).read()[username],
) {
    const client = await mqtt.connectAsync(
        `mqtts://127.0.0.1:${read("MQTT_PORT")}`,
        {
            protocolVersion: 5,
            username,
            password: password ?? "",
            reconnectPeriod: 0,
        },
    )
    await client.publishAsync(
        `aton/v1/${username}/telemetry`,
        JSON.stringify({
            event_id: randomUUID(),
            event_type: "telemetry.battery.reading",
            schema_version: 1,
            occurred_at: new Date().toISOString(),
            payload: {
                soc_percent: values.soc ?? 50,
                soh_percent: 97.2,
                voltage_v: 51,
                current_a: 12,
                temperature_c: values.temperature ?? 30,
                power_kw: values.power ?? 0,
            },
        }),
        { qos: 1 },
    )
    await client.endAsync()
}
