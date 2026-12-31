import { randomUUID } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import mqtt from "mqtt"
import type pg from "pg"
import { expect } from "vitest"
import { DeviceRegistry } from "../../scripts/lib/devices.mjs"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { newId } from "./people.js"

const { read: env, registryOptions } = currentStack()
export const registry = new DeviceRegistry(registryOptions)

/** Equipamento de Ana, com a instalação no fuso de São Paulo. */
export async function device(asset: string) {
    const organization = newId()
    const username = `${organization}/site_001/${asset}`
    const credentials = await registry.provision([username])
    const site = `/organizations/${organization}/sites/site_001`
    return {
        organization,
        username,
        password: credentials[username],
        site,
        path: `${site}/assets/${asset}`,
    }
}

/**
 * Atualiza os agregados por hora. Leituras de um período já materializado só aparecem
 * neles depois disto, e quem materializa pode ser outro teste ou a rotina do banco.
 */
export const refreshHourly = (
    db: pg.Pool,
    kind: "battery" | "load" | "solar",
) =>
    db.query(
        `CALL refresh_continuous_aggregate('${kind}_hourly', now() - INTERVAL '30 days', now() - INTERVAL '1 hour')`,
    )

export const battery = (occurredAt: number, soc: number) => ({
    event_id: randomUUID(),
    event_type: "telemetry.battery.reading",
    schema_version: 1,
    occurred_at: new Date(occurredAt).toISOString(),
    payload: {
        soc_percent: soc,
        soh_percent: 97,
        voltage_v: 51,
        current_a: 12,
        temperature_c: 30,
        power_kw: 0.6,
    },
})

/** Tenta por até 30 s: após uma queda do banco, o EMQX demora a aceitar conexões. */
async function connect(username: string, password?: string) {
    const deadline = Date.now() + 30_000
    for (;;) {
        try {
            return await mqtt.connectAsync(
                `mqtts://127.0.0.1:${env("MQTT_PORT")}`,
                { protocolVersion: 5, username, password, reconnectPeriod: 0 },
            )
        } catch (error) {
            if (Date.now() > deadline) throw error
            await sleep(500)
        }
    }
}

/** Publica como o próprio equipamento, sem esperar o processamento. */
export async function send(
    { username, password }: { username: string; password?: string },
    ...messages: ReturnType<typeof battery>[]
) {
    const client = await connect(username, password)
    for (const message of messages)
        await client.publishAsync(
            `aton/v1/${username}/telemetry`,
            JSON.stringify(message),
            { qos: 1 },
        )
    await client.endAsync()
}

/** Publica e espera a última mensagem chegar ao banco. */
export async function publish(
    db: pg.Pool,
    source: { username: string; password?: string },
    ...messages: ReturnType<typeof battery>[]
) {
    await send(source, ...messages)
    await expect
        .poll(
            async () =>
                (
                    await db.query(
                        "SELECT 1 FROM battery_readings WHERE event_id = $1",
                        [messages.at(-1)?.event_id],
                    )
                ).rowCount,
            { timeout: 30_000 },
        )
        .toBe(1)
}
