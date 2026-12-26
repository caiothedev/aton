// Roda os testes de integração em uma pilha isolada.
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { root } from "./lib/local.mjs"
import { withStack } from "./lib/stack.mjs"

const vitest = join(root, "node_modules", "vitest", "vitest.mjs")
process.exitCode = withStack(
    { project: "aton-test", logLevel: "debug" },
    (env) =>
        spawnSync(process.execPath, [vitest, "run", "--reporter=verbose"], {
            cwd: join(root, "tests", "integration"),
            env,
            stdio: "inherit",
        }).status ?? 1,
)
