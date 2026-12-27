// Roda um cenário no ambiente local. Os argumentos vão para o simulador.
import { spawnSync } from "node:child_process"
import { cli, localRegistry, root } from "./lib/local.mjs"
import { runOnce, simulate } from "./lib/simulate.mjs"

await cli(async () => {
    const args = process.argv.slice(2)
    const registry = localRegistry()
    const target = { compose: [], cwd: root, env: process.env, verbose: true }
    const build = spawnSync(
        "docker",
        ["compose", "--profile", "simulation", "build", "-q", "simulator"],
        { cwd: root, stdio: "inherit" },
    )
    if (build.status !== 0) throw new Error("falha ao construir o simulador")
    const offline = args.some((arg) =>
        /^(stdout|--output=stdout|--help|-h)$/.test(arg),
    )
    if (offline) process.stdout.write(await runOnce(target, "simulator", args))
    else await simulate(target, registry, args)
})
