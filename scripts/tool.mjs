// Executa go, gofmt ou uv no diretório atual. Usa o binário local quando ele
// existe e, caso contrário, a mesma versão em um container.
import { spawnSync } from "node:child_process"
import { relative } from "node:path"
import { fileURLToPath } from "node:url"

const GO_IMAGE = "golang:1.27.5"
const UV_IMAGE = "astral/uv:0.14.0-python3.13-trixie-slim"

const [tool, ...args] = process.argv.slice(2)
const root = fileURLToPath(new URL("..", import.meta.url))
const cwd = relative(root, process.cwd()).replaceAll("\\", "/")
// gofmt -l sai com 0 mesmo quando há arquivos fora do padrão.
const capture = tool === "gofmt"
const stdio = ["inherit", capture ? "pipe" : "inherit", "inherit"]

const containers = {
    go: [
        ["-v", "aton-go-mod:/go/pkg/mod", "-v", "aton-go-build:/root/.cache"],
        GO_IMAGE,
    ],
    uv: [
        [
            ...[
                "-v",
                "aton-uv-cache:/root/.cache/uv",
                "-v",
                "aton-uv-venvs:/venvs",
            ],
            ...[
                "-e",
                `UV_PROJECT_ENVIRONMENT=/venvs/${cwd.replaceAll("/", "-")}`,
            ],
            ...["-e", "UV_LINK_MODE=copy", "-e", "PYTHONDONTWRITEBYTECODE=1"],
        ],
        UV_IMAGE,
    ],
}
containers.gofmt = containers.go

if (!containers[tool]) {
    console.error("uso: node tool.mjs <go|gofmt|uv> [argumentos]")
    process.exit(2)
}

let result = spawnSync(tool, args, { stdio })
if (result.error?.code === "ENOENT") {
    const [options, image] = containers[tool]
    result = spawnSync(
        "docker",
        [
            ...["run", "--rm", "-v", `${root}:/workspace`],
            ...["-w", `/workspace/${cwd}`, ...options, image, tool, ...args],
        ],
        { stdio },
    )
}
if (result.error) {
    console.error(`não foi possível executar ${tool}: ${result.error.message}`)
    process.exit(1)
}
const output = capture ? result.stdout.toString().trim() : ""
if (output) console.error(`Arquivos fora do padrão gofmt:\n${output}`)
process.exit(output ? 1 : (result.status ?? 1))
