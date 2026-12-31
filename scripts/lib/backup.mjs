import { spawn } from "node:child_process"

/** O início do backup está no nome: aton-20261231T030000Z.dump */
const NAME = /^aton-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z\.dump$/

/** Folga para relógios diferentes e mensagens que ainda estavam sendo gravadas. */
const MARGIN_MS = 5 * 60_000

/** Precisam estar parados na troca: usam o banco. */
const CLIENTS = [
    "web",
    "api",
    "telemetry-ingestion",
    "telemetry-processor",
    "telemetry-processor-replica",
    "alert-monitor",
    "outbox-relay",
    "energy-planner",
    "emqx",
]

/**
 * @param {import("./simulate.mjs").Target} target
 * @param {string[]} args
 * @returns {Promise<string>} stdout
 */
function compose(target, ...args) {
    return new Promise((resolve, reject) => {
        const child = spawn("docker", ["compose", ...target.compose, ...args], {
            cwd: target.cwd,
            env: target.env,
            stdio: ["ignore", "pipe", "pipe"],
        })
        let stdout = ""
        let stderr = ""
        child.stdout.setEncoding("utf8").on("data", (data) => (stdout += data))
        child.stderr
            .setEncoding("utf8")
            .on("data", (data) => (stderr = (stderr + data).slice(-3000)))
        child.on("error", reject)
        child.on("close", (code) =>
            code === 0
                ? resolve(stdout.trim())
                : reject(new Error(`docker compose ${args[0]}: ${stderr}`)),
        )
    })
}

/** @param {import("./simulate.mjs").Target} target @param {string[]} args */
const tool = (target, ...args) =>
    compose(target, "run", "--rm", "--no-deps", "-T", ...args)

/**
 * Faz um backup agora.
 * @param {import("./simulate.mjs").Target} target
 * @returns {Promise<string>} Nome do arquivo
 */
export const backup = (target) => tool(target, "backup", "once")

/**
 * Carrega o backup em um banco à parte, `aton_restored`, sem parar nada.
 * @param {import("./simulate.mjs").Target} target
 * @param {string} file
 */
export async function load(target, file) {
    startOf(file)
    await tool(target, "restore", "load", file)
}

/** @param {string} file */
function startOf(file) {
    const [, year, month, day, hour, minute, second] = NAME.exec(file) ?? []
    if (!year) throw new Error(`${file}: use o nome de um arquivo de backup`)
    return Date.parse(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`)
}

/**
 * Põe o banco carregado por `load` em uso e reprocessa a telemetria recebida desde o
 * backup, que continua no Redpanda por 7 dias. Os consumers ignoram o que já existe.
 * @param {import("./simulate.mjs").Target} target
 * @param {string} file
 * @returns {Promise<string>} Nome em que o banco anterior ficou guardado
 */
export async function swap(target, file) {
    const since = startOf(file) - MARGIN_MS
    const running = (await compose(target, "ps", "--services")).split("\n")
    const clients = CLIENTS.filter((name) => running.includes(name))
    await compose(target, "stop", ...clients)
    try {
        const previous = await tool(target, "restore", "swap")
        for (const group of ["telemetry-processor", "alert-monitor"])
            await compose(
                target,
                ...["exec", "-T", "redpanda"],
                ...["rpk", "group", "seek", group, "--to", String(since)],
            )
        // O backup pode ser de antes das últimas migrações.
        await compose(target, "run", "--rm", "-T", "migrate")
        return previous
    } finally {
        await compose(target, "up", "-d", "--wait", "--no-deps", ...clients)
    }
}
