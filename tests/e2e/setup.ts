import { currentStack } from "../../scripts/lib/stack.mjs"
import { DeviceRegistry } from "../../scripts/lib/devices.mjs"
import { batteryOf, monitored } from "./battery.js"
import { viewports } from "./playwright.config.js"
import { simulate } from "../../scripts/lib/simulate.mjs"

/** Ana tem uma instalação com o último dia simulado e outra vazia; Bruno, nada. */
export default async function setup() {
    const { target, registryOptions } = currentStack()
    const registry = new DeviceRegistry(registryOptions)
    const start = new Date(Date.now() - 24 * 3_600_000)
    await simulate(target, registry, [...["--start", start.toISOString()]])
    const request = async (path: string, body: object, method = "POST") => {
        const response = await fetch(registryOptions.api + path, {
            method,
            headers: {
                authorization: `Bearer ${await registryOptions.token()}`,
                "content-type": "application/json",
            },
            body: JSON.stringify(body),
        })
        if (!response.ok) throw new Error(`${path}: ${await response.text()}`)
    }
    const batteries = Object.keys(viewports).flatMap((project) => [
        batteryOf(project),
        monitored(project),
    ])
    await registry.provision(batteries)
    for (const username of batteries) {
        const [organization, site, asset] = username.split("/")
        await request(
            `/organizations/${organization}/sites/${site}/assets/${asset}`,
            {
                configuration: {
                    min_soc_percent: 10,
                    max_soc_percent: 95,
                    max_temperature_c: 45,
                },
            },
            "PATCH",
        )
    }
    await request("/organizations/org_001/sites", {
        id: "site_vazio",
        name: "Galpão",
        timezone: "America/Manaus",
    })
    await request("/organizations", { id: "org_002", name: "Outra fazenda" })
}
