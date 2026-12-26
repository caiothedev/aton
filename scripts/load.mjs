// Mede o pipeline sob carga em uma pilha isolada. Aceita os argumentos do teste.
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { root } from "./lib/local.mjs"
import { withStack } from "./lib/stack.mjs"

process.exitCode = withStack(
    { project: "aton-load", logLevel: "info" },
    (env) =>
        spawnSync(
            process.execPath,
            ["ingestion.ts", ...process.argv.slice(2)],
            {
                cwd: join(root, "tests", "performance"),
                env,
                stdio: "inherit",
            },
        ).status ?? 1,
)
