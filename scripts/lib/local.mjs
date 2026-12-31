import { existsSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { DeviceRegistry } from "./devices.mjs"
import { tokenSource } from "./token.mjs"

export const root = fileURLToPath(new URL("../..", import.meta.url))

/** Ambiente de desenvolvimento, configurado pelo .env. */
export function loadLocalEnv() {
    const file = join(root, ".env")
    if (!existsSync(file)) throw new Error("rode npm run setup antes")
    process.loadEnvFile(file)
}

/** Cadastro de equipamentos do ambiente de desenvolvimento, em nome de ana. */
export function localRegistry() {
    loadLocalEnv()
    return new DeviceRegistry({
        file: join(root, ".devices.json"),
        api: localApi(),
        token: tokenSource(localUser("ana")),
    })
}

/** A pilha de desenvolvimento, para os comandos que usam o Compose. */
export function localTarget() {
    loadLocalEnv()
    return { compose: [], cwd: root, env: process.env }
}

export const localApi = () =>
    `http://127.0.0.1:${process.env.API_PORT ?? 8000}/api/v1`

/** @param {string} username Um dos usuários de demonstração */
export const localUser = (username) => ({
    port: process.env.API_PORT ?? "8000",
    username,
    password: process.env.DEMO_PASSWORD ?? "",
})

/** @param {() => Promise<void>} main */
export async function cli(main) {
    try {
        await main()
    } catch (error) {
        const { message, cause } = /** @type {Error} */ (error)
        console.error(
            message === "fetch failed"
                ? "o ambiente está fora do ar; rode npm run dev:up"
                : message,
        )
        if (cause && message !== "fetch failed") console.error(cause)
        process.exitCode = 1
    }
}
