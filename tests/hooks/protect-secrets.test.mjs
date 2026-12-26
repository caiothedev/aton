import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const cwd = fileURLToPath(new URL("../..", import.meta.url))

function runHook(input) {
    // Caminho relativo: no Windows, "bash" pode ser o do Git ou o do WSL.
    const bash =
        process.platform === "win32"
            ? "C:/Program Files/Git/bin/bash.exe"
            : "bash"
    return spawnSync(bash, [".claude/hooks/protect-secrets.sh"], {
        cwd,
        input,
        encoding: "utf8",
    })
}

const call = (tool_input) => runHook(JSON.stringify({ tool_input }))

const blocked = [
    { file_path: "C:\\Users\\dev\\aton\\.env" },
    { file_path: "/repo/.ENV" },
    { file_path: "/repo/.env.production" },
    { file_path: "/repo/.devices.json" },
    { file_path: "/repo/certs/device.key" },
    { path: "/repo/.env", pattern: "PASSWORD" },
    { glob: "**/.env*", pattern: "PASSWORD" },
    { glob: "{.env,README.md}", pattern: "PASSWORD" },
    { command: "cat .env" },
    { command: 'cat "./.env"' },
    { command: "cat .env*" },
    { command: "source .env; echo ok" },
    { command: "grep PASSWORD <.env" },
    { command: "Get-Content .\\.env" },
    { command: "git add -f .env" },
    { command: "git show HEAD:.env" },
    { command: "docker compose --env-file=.env up" },
    { command: "cp ~/.ssh/id_ed25519 /tmp" },
    { command: "docker compose config" },
]

const allowed = [
    { file_path: "/repo/.env.example" },
    { file_path: "/repo/src/environment.ts" },
    { file_path: "/repo/src/keyboard.ts" },
    { path: "/repo", pattern: "PASSWORD" },
    { command: "cat .env.example" },
    { command: "node -e 'console.log(process.env.HOME)'" },
    { command: "npm run setup && npm run dev:up" },
    { command: "docker compose config --no-interpolate" },
    { command: "git config user.name" },
    {},
]

for (const input of blocked)
    test(`bloqueia ${JSON.stringify(input)}`, () => {
        const { status, stderr } = call(input)
        assert.equal(status, 2)
        assert.match(stderr, /^protect-secrets: /)
    })

for (const input of allowed)
    test(`permite ${JSON.stringify(input)}`, () => {
        const { status, stderr } = call(input)
        assert.equal(status, 0, stderr)
    })

test("bloqueia quando não entende a entrada", () => {
    assert.equal(runHook("não é JSON").status, 2)
})
