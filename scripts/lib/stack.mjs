import { execFile, spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseEnv, promisify } from "node:util"
import { renderEnv } from "../setup.mjs"
import { root } from "./local.mjs"
import { tokenSource } from "./token.mjs"

const run = promisify(execFile)

/**
 * Sobe uma pilha com projeto, portas e volumes próprios, chama `run` e remove
 * tudo no final. Nunca toca no ambiente de desenvolvimento.
 * @param {{ project: string, logLevel: string, web?: boolean }} options `web` inclui o dashboard
 * @param {(env: NodeJS.ProcessEnv) => number} run
 */
export function withStack({ project, logLevel, web = false }, run) {
    const directory = mkdtempSync(join(tmpdir(), `${project}-`))
    const envFile = join(directory, ".env")
    const content = renderEnv({
        POSTGRES_PORT: "56432",
        MQTT_PORT: "21883",
        EMQX_DASHBOARD_PORT: "28083",
        REDPANDA_PORT: "29092",
        INGESTION_HTTP_PORT: "29101",
        PROCESSOR_HTTP_PORT: "29102",
        API_PORT: "28000",
        API_OPS_PORT: "29103",
        WEB_PORT: "23000",
        HTTPS_PORT: "23443",
        LOG_LEVEL: logLevel,
    })
    writeFileSync(envFile, content, { mode: 0o600 })

    // Variáveis do processo têm prioridade no Compose; assim o .env local não vaza.
    const caFile = join(directory, "ca.crt")
    const backups = join(directory, "backups")
    mkdirSync(backups)
    const env = {
        ...process.env,
        ...parseEnv(content),
        // Os testes não esperam os prazos normais dos alertas.
        ALERT_SCAN_INTERVAL: "1s",
        ALERT_RESOLVE_AFTER: "2s",
        // Nem a próxima tentativa de planejar uma instalação.
        PLANNER_SCAN_INTERVAL_SECONDS: "1",
        PLANNER_RETRY_INTERVAL_SECONDS: "2",
        // Os testes repetem pedidos que uma pessoa faz poucas vezes.
        API_REQUESTS_PER_MINUTE: "10000",
        BACKUP_DIR: backups,
        // Quem apaga os arquivos no final é este processo.
        BACKUP_USER: `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`,
        // Vale para os processos dos testes, iniciados depois que o arquivo existe.
        NODE_EXTRA_CA_CERTS: caFile,
        ATON_STACK_PROJECT: project,
        ATON_STACK_ENV_FILE: envFile,
        ATON_STACK_DEVICES_FILE: join(directory, "devices.json"),
    }
    // Sem ele, os testes do pipeline não esperam o build do dashboard.
    const skipped = web ? [] : ["web"]
    const profiles = ["simulation", "tools", "scale"].flatMap((name) => [
        "--profile",
        name,
    ])
    const options = ["compose", "-p", project, "--env-file", envFile]
    /** @param {string[]} args */
    const compose = (...args) =>
        spawnSync("docker", [...options, ...args], {
            cwd: root,
            env,
            stdio: "inherit",
        }).status ?? 1
    /** @param {string[]} args */
    const services = (...args) =>
        spawnSync("docker", [...options, ...args, "config", "--services"], {
            cwd: root,
            env,
            encoding: "utf8",
        })
            .stdout.split("\n")
            .filter((name) => name && !skipped.includes(name))

    let status = 1
    try {
        // Constrói tudo antes, para não gastar com imagens o tempo dos testes.
        status = compose(...profiles, "build", ...services(...profiles))
        if (status === 0)
            status = compose(
                ...["up", "-d", "--wait", "--wait-timeout", "180"],
                ...services(),
            )
        if (status === 0) {
            // A autoridade que assinou os certificados desta pilha.
            const { stdout } = spawnSync(
                "docker",
                [...options, "exec", "-T", "emqx", "cat", "/tls/ca.crt"],
                { cwd: root, env },
            )
            writeFileSync(caFile, stdout)
            status = run(env)
        }
        if (status !== 0) compose("logs", "--tail", "40")
    } finally {
        compose(...profiles, "down", "-v", "--rmi", "local", "--remove-orphans")
        rmSync(directory, { recursive: true, force: true })
    }
    return status
}

/** A pilha criada por withStack, vista de dentro dos testes. */
export function currentStack() {
    /** @param {string} name */
    const read = (name) => {
        const value = process.env[name]
        if (!value) throw new Error(`${name} não definida; use os comandos npm`)
        return value
    }
    const target = {
        compose: [
            ...["-p", read("ATON_STACK_PROJECT")],
            ...["--env-file", read("ATON_STACK_ENV_FILE")],
        ],
        cwd: root,
        env: process.env,
    }
    return {
        read,
        /** Métricas de um serviço, pela variável da porta dele. @param {string} port */
        metrics: async (port) => {
            const response = await fetch(
                `http://127.0.0.1:${read(port)}/metrics`,
                {
                    headers: {
                        authorization: `Bearer ${read("METRICS_PASSWORD")}`,
                    },
                },
            )
            if (!response.ok) throw new Error(`${port}: ${response.status}`)
            return response.text()
        },
        /**
         * Tokens dos links já enviados a alguém, do mais antigo ao mais novo. Sem uma
         * chave da Resend, os e-mails vão para o log da API.
         * @param {string} address @param {string} path Página do link
         */
        async emailedTokens(address, path) {
            const { stdout } = await run(
                "docker",
                [
                    ...["compose", ...target.compose],
                    ...["logs", "--no-log-prefix", "api"],
                ],
                {
                    cwd: root,
                    env: process.env,
                    maxBuffer: 64 * 1024 * 1024,
                },
            )
            return stdout
                .split("\n")
                .filter((line) => line.includes("only logged"))
                .map((line) => JSON.parse(line).email)
                .filter(({ to }) => to === address)
                .map(
                    ({ text }) =>
                        new URL(/https?:\/\/\S+/.exec(text)?.[0] ?? ""),
                )
                .filter(({ pathname }) => pathname === path)
                .map((url) => url.searchParams.get("token") ?? "")
        },
        target,
        registryOptions: {
            file: read("ATON_STACK_DEVICES_FILE"),
            api: `http://127.0.0.1:${read("API_PORT")}/api/v1`,
            token: tokenSource({
                port: read("API_PORT"),
                username: "ana",
                password: read("DEMO_PASSWORD"),
            }),
        },
        database: {
            host: "127.0.0.1",
            port: Number(read("POSTGRES_PORT")),
            user: "aton",
            password: read("POSTGRES_ADMIN_PASSWORD"),
            database: "aton",
            ssl: true,
        },
    }
}
