import { currentStack } from "../../scripts/lib/stack.mjs"
import { DeviceRegistry } from "../../scripts/lib/devices.mjs"
import { batteryOf, monitored, planned } from "./battery.js"
import { viewports } from "./playwright.config.js"
import { simulate } from "../../scripts/lib/simulate.mjs"

/** Ana tem uma instalação com o último dia simulado e outra vazia; Bruno, nada. */
export default async function setup() {
    const { target, registryOptions } = currentStack()
    const registry = new DeviceRegistry(registryOptions)
    const start = new Date(Date.now() - 24 * 3_600_000)
    const day = ["--start", start.toISOString()]
    await simulate(target, registry, day)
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

    for (const project of Object.keys(viewports)) {
        const organization = planned(project)
        await simulate(target, registry, [
            ...day,
            ...["--organization", organization],
        ])
        const site = `/organizations/${organization}/sites/site_sunny_day`
        await request(
            `${site}/assets/battery_001`,
            {
                configuration: {
                    capacity_kwh: 10,
                    min_soc_percent: 10,
                    max_soc_percent: 95,
                    max_charge_kw: 3,
                    max_discharge_kw: 3,
                },
            },
            "PATCH",
        )
        await request(
            `${site}/assets/grid_001`,
            { configuration: { import_limit_kw: 10, export_limit_kw: 5 } },
            "PATCH",
        )
        await request(
            `${site}/tariffs/2026-01-01`,
            {
                name: "Branca",
                currency: "BRL",
                import_price_per_kwh: 0.75,
                export_price_per_kwh: 0.4,
                periods: [
                    {
                        name: "Ponta",
                        days: [1, 2, 3, 4, 5, 6, 7],
                        start_time: "18:00",
                        end_time: "21:00",
                        import_price_per_kwh: 1.2,
                    },
                ],
            },
            "PUT",
        )
    }
}
