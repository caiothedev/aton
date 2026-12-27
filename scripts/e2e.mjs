// Testa o dashboard no navegador, em uma pilha isolada com um cenário simulado.
import { spawnSync } from "node:child_process"
import { join } from "node:path"
import { root } from "./lib/local.mjs"
import { withStack } from "./lib/stack.mjs"

const cli = join(root, "node_modules", "@playwright", "test", "cli.js")
/** @param {string[]} args @param {NodeJS.ProcessEnv} env */
const playwright = (args, env) =>
    spawnSync(process.execPath, [cli, ...args], {
        cwd: join(root, "tests", "e2e"),
        env,
        stdio: "inherit",
    }).status ?? 1

// Só baixa o navegador se esta versão ainda não estiver no computador.
process.exitCode =
    playwright(["install", "--only-shell", "chromium"], process.env) ||
    withStack({ project: "aton-e2e", logLevel: "info", web: true }, (env) =>
        playwright(["test", ...process.argv.slice(2)], env),
    )
