import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const path = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url))

/** Preenche as senhas vazias do .env.example com valores aleatórios. */
export function renderEnv(overrides = {}) {
    return readFileSync(path(".env.example"), "utf8")
        .split(/\r?\n/)
        .map((line) => {
            const [, key, value] = /^([A-Z_]+)=(.*)$/.exec(line) ?? []
            if (!key) return line
            if (key in overrides) return `${key}=${overrides[key]}`
            if (key.endsWith("_PASSWORD") && value === "")
                return `${key}=${randomBytes(24).toString("hex")}`
            return line
        })
        .join("\n")
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    if (existsSync(path(".env"))) {
        console.log(".env já existe; nada foi alterado.")
    } else {
        writeFileSync(path(".env"), renderEnv(), { mode: 0o600 })
        console.log(".env criado com senhas aleatórias.")
    }
}
