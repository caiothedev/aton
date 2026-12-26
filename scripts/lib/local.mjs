import { existsSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { DeviceRegistry } from "./devices.mjs"

export const root = fileURLToPath(new URL("../..", import.meta.url))

/** Ambiente de desenvolvimento, configurado pelo .env. */
export function localRegistry() {
    const file = join(root, ".env")
    if (!existsSync(file)) throw new Error("rode npm run setup antes")
    process.loadEnvFile(file)
    return new DeviceRegistry({
        file: join(root, ".devices.json"),
        api: `http://127.0.0.1:${process.env.EMQX_DASHBOARD_PORT ?? 18083}`,
        adminPassword: process.env.EMQX_DASHBOARD_PASSWORD ?? "",
    })
}

/** @param {() => Promise<void>} main */
export async function cli(main) {
    try {
        await main()
    } catch (error) {
        const { message, cause } = /** @type {Error} */ (error)
        console.error(
            message === "fetch failed"
                ? "EMQX fora do ar; rode npm run dev:up"
                : message,
        )
        if (cause && message !== "fetch failed") console.error(cause)
        process.exitCode = 1
    }
}
