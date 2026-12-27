import { spawn } from "node:child_process"

/**
 * @typedef {object} Target
 * @property {string[]} compose Opções do docker compose que escolhem a pilha
 * @property {string} cwd
 * @property {NodeJS.ProcessEnv} env
 * @property {boolean} [verbose] Mostra o stderr do container enquanto ele roda
 */

/**
 * Roda um container avulso do Compose e devolve o que ele escreveu em stdout.
 * @param {Target} target
 * @param {string} service
 * @param {string[]} args
 * @param {string} [input]
 * @returns {Promise<string>}
 */
export function runOnce(target, service, args, input = "") {
    return new Promise((resolve, reject) => {
        const child = spawn(
            "docker",
            [
                ...["compose", ...target.compose],
                ...["--profile", "simulation", "--profile", "tools"],
                ...["run", "--rm", "--no-deps", "-T", service, ...args],
            ],
            { cwd: target.cwd, env: target.env },
        )
        let stdout = ""
        let stderr = ""
        child.stdout.setEncoding("utf8").on("data", (data) => (stdout += data))
        child.stderr.setEncoding("utf8").on("data", (data) => {
            // Só o final interessa, e uma simulação contínua não termina.
            stderr = (stderr + data).slice(-2000)
            if (target.verbose) process.stderr.write(data)
        })
        child.on("error", reject)
        child.on("close", (code) => {
            if (code === 0) {
                resolve(stdout)
            } else {
                reject(new Error(`${service} terminou com ${code}: ${stderr}`))
            }
        })
        // O container pode terminar sem ler a entrada.
        child.stdin.on("error", () => {})
        child.stdin.end(input)
    })
}

/**
 * Cadastra os equipamentos do cenário e roda a simulação. As senhas seguem por
 * stdin, para não aparecerem em argumentos nem em docker inspect.
 * @param {Target} target
 * @param {import("./devices.mjs").DeviceRegistry} registry
 * @param {string[]} args
 */
export async function simulate(target, registry, args) {
    const devices = JSON.parse(
        await runOnce(target, "simulator", [...args, "--list-devices"]),
    )
    const credentials = await registry.provision(devices)
    return runOnce(
        target,
        "simulator",
        [...args, "--credentials-stdin"],
        JSON.stringify(credentials),
    )
}
