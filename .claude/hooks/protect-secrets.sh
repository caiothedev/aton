#!/usr/bin/env bash
# Hook PreToolUse do Claude Code: impede que o agente leia, altere ou envie ao
# Git arquivos com segredos. Recebe a chamada em JSON por stdin; sair com 2
# bloqueia a chamada e devolve o motivo ao agente.
#
# É uma proteção contra descuido. Um comando que monte o nome do arquivo aos
# pedaços passa, e scripts do projeto continuam lendo o que precisam.
set -uo pipefail

if ! command -v node >/dev/null 2>&1; then
    echo "protect-secrets: Node.js não encontrado; bloqueando por segurança." >&2
    exit 2
fi

node -e '
const secret = [
    /^\.env(?!\.example$)([.*?\[{].*)?$/, // .env, .env.local, .env*; .env.example é livre
    /^\.devices\.json$/,
    /\.(pem|key|p12|pfx|jks)$/,
    /^id_(rsa|dsa|ecdsa|ed25519)$/,
    /^credentials\.json$/,
    /^\.(npmrc|netrc|pgpass)$/,
]

const block = (reason) => {
    console.error(`protect-secrets: ${reason}`)
    process.exit(2)
}

const findSecret = (text, separators) =>
    text
        .replaceAll("\\", "/")
        .split(separators)
        .map((part) => part.split("/").at(-1).toLowerCase())
        .find((name) => secret.some((pattern) => pattern.test(name)))

let input = ""
process.stdin.setEncoding("utf8")
process.stdin.on("data", (chunk) => (input += chunk))
process.stdin.on("end", () => {
    let call
    try {
        call = JSON.parse(input).tool_input ?? {}
    } catch {
        block("entrada inválida; bloqueando por segurança.")
    }
    const text = (value) => (typeof value === "string" ? value : "")

    for (const field of ["file_path", "notebook_path", "path", "glob"]) {
        const found = findSecret(text(call[field]), /[:,{}]/)
        if (found) block(`${found} guarda segredos. Use .env.example como referência.`)
    }

    const command = text(call.command)
    const found = findSecret(command, /[\s"\x27`;|&<>()=,:{}$]+/)
    if (found) block(`o comando usa ${found}, que guarda segredos.`)
    // Mostra o Compose com as senhas do .env já preenchidas.
    if (/\bcompose\b[^;|&\n]*\sconfig\b(?![^;|&\n]*\s(--no-interpolate|--services|--quiet|-q)\b)/.test(command))
        block("docker compose config mostra as senhas; use --no-interpolate.")
})
'
status=$?
# Qualquer falha do próprio hook também bloqueia.
[ "$status" -eq 0 ] || exit 2
