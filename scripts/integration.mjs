// Sobe uma pilha isolada (projeto, portas e volumes próprios), roda os testes de
// integração e remove tudo no final, inclusive os volumes de teste.
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { parseEnv } from "node:util"
import { renderEnv } from "./setup.mjs"

const root = fileURLToPath(new URL("..", import.meta.url))
const directory = mkdtempSync(join(tmpdir(), "aton-test-"))
const envFile = join(directory, ".env")
const content = renderEnv({
    POSTGRES_PORT: "56432",
    MQTT_PORT: "21883",
    EMQX_DASHBOARD_PORT: "28083",
    REDPANDA_PORT: "29092",
    INGESTION_HTTP_PORT: "29101",
    PROCESSOR_HTTP_PORT: "29102",
    LOG_LEVEL: "debug",
})
writeFileSync(envFile, content, { mode: 0o600 })

// Variáveis do processo têm prioridade no Compose; assim o .env local não vaza.
const env = {
    ...process.env,
    ...parseEnv(content),
    ATON_TEST_ENV_FILE: envFile,
}
const compose = (...args) =>
    spawnSync(
        "docker",
        ["compose", "-p", "aton-test", "--env-file", envFile, ...args],
        {
            cwd: root,
            env,
            stdio: "inherit",
        },
    ).status ?? 1

let status = 1
try {
    // Inclui o simulador, para os testes não gastarem tempo construindo imagens.
    status = compose("--profile", "simulation", "build")
    if (status === 0)
        status = compose("up", "-d", "--wait", "--wait-timeout", "180")
    if (status === 0) {
        const vitest = join(root, "node_modules", "vitest", "vitest.mjs")
        status =
            spawnSync(process.execPath, [vitest, "run", "--reporter=verbose"], {
                cwd: join(root, "tests", "integration"),
                env,
                stdio: "inherit",
            }).status ?? 1
    }
    if (status !== 0) compose("logs", "--tail", "40")
} finally {
    compose("--profile", "simulation", "down", "-v", "--remove-orphans")
    rmSync(directory, { recursive: true, force: true })
}
process.exit(status)
