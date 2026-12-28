import { randomBytes } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { parseEnv } from "node:util"

const path = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url))

/** Preenche as senhas e os segredos vazios do .env.example com valores aleatórios. */
export function renderEnv(overrides = {}) {
    return readFileSync(path(".env.example"), "utf8")
        .split(/\r?\n/)
        .map((line) => {
            const [, key, value] = /^([A-Z_]+)=(.*)$/.exec(line) ?? []
            if (!key) return line
            if (key in overrides) return `${key}=${overrides[key]}`
            if (/_(PASSWORD|SECRET)$/.test(key) && value === "")
                return `${key}=${randomBytes(24).toString("hex")}`
            return line
        })
        .join("\n")
}

/**
 * Acrescenta ao conteúdo de um .env as variáveis novas do .env.example, sem tocar
 * nas que já existem.
 * @param {string} current
 */
export function completeEnv(current) {
    const known = parseEnv(current)
    const missing = Object.entries(parseEnv(renderEnv())).filter(
        ([key]) => !(key in known),
    )
    const lines = missing.map(([key, value]) => `${key}=${value}\n`)
    return {
        added: missing.map(([key]) => key),
        content: `${current.trimEnd()}\n${lines.join("")}`,
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    if (existsSync(path(".env"))) {
        const { added, content } = completeEnv(
            readFileSync(path(".env"), "utf8"),
        )
        if (added.length > 0) writeFileSync(path(".env"), content)
        console.log(
            added.length > 0
                ? `.env atualizado com ${added.join(", ")}.`
                : ".env já está completo; nada foi alterado.",
        )
    } else {
        writeFileSync(path(".env"), renderEnv(), { mode: 0o600 })
        console.log(".env criado com senhas aleatórias.")
    }
}
