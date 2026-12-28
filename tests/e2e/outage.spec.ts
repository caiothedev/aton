import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { expect, test } from "@playwright/test"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { signIn, SITE } from "./people.js"

const { target } = currentStack()
const compose = (...args: string[]) =>
    promisify(execFile)("docker", ["compose", ...target.compose, ...args], {
        cwd: target.cwd,
        env: target.env,
    })

test("para rápido mesmo com o tempo real aberto", async ({ page }) => {
    test.setTimeout(90_000)
    await signIn(page)
    await page.evaluate(
        (url) =>
            new Promise((resolve) => {
                const source = new EventSource(url)
                source.addEventListener("ready", resolve)
            }),
        `/api/v1${SITE}/stream`,
    )
    const start = Date.now()
    await compose("stop", "web")
    const elapsed = Date.now() - start
    await compose("up", "-d", "--wait", "--no-deps", "web")
    expect(elapsed).toBeLessThan(8_000)
})

test("uma conexão que fica muda é percebida, e a tela se recupera", async ({
    page,
}) => {
    test.setTimeout(120_000)
    await signIn(page)
    const lost = page.getByText(/Conexão perdida\. Última atualização às/)
    const live = page.getByText(/^Atualizado há/)
    await expect(page.getByRole("status", { name: "Carregando" })).toHaveCount(
        0,
    )
    await expect(live.first()).toBeVisible()
    // Congelada, a API não fecha a conexão nem responde.
    await compose("pause", "api")
    try {
        await expect(lost).toBeVisible({ timeout: 45_000 })
        await expect(live).toHaveCount(0)
    } finally {
        await compose("unpause", "api")
    }
    await expect(lost).toBeHidden({ timeout: 30_000 })
    await expect(live.first()).toBeVisible()
})

test("a saúde do sistema mostra quem parou e quem dependia dele", async ({
    page,
}) => {
    test.setTimeout(150_000)
    await signIn(page, "ana", "/organizations/org_001/health")
    const row = (name: string) =>
        page.getByRole("row").filter({ hasText: name })
    await expect(
        page.getByRole("heading", { name: "Todos os serviços respondem" }),
    ).toBeVisible()
    await compose("stop", "timescaledb")
    try {
        await expect(row("Banco de dados")).toContainText("Não responde", {
            timeout: 30_000,
        })
        await expect(row("Processador")).toContainText(
            "Responde, mas não está pronto",
        )
        await expect(row("Redpanda")).toContainText(/Responde$/)
    } finally {
        await compose("up", "-d", "--wait", "--no-deps", "timescaledb")
    }
    await expect(
        page.getByRole("heading", { name: "Todos os serviços respondem" }),
    ).toBeVisible({ timeout: 45_000 })
})

test("sem a API, a página explica e se recupera", async ({ page }) => {
    test.setTimeout(90_000)
    await signIn(page)
    await compose("stop", "api")
    try {
        await page.goto(`${SITE}/assets`)
        await expect(
            page.getByRole("heading", {
                name: "Não foi possível carregar os dados",
            }),
        ).toBeVisible()
    } finally {
        await compose("up", "-d", "--wait", "--no-deps", "api")
    }
    await page.getByRole("button", { name: "Tentar novamente" }).click()
    await expect(
        page.getByRole("heading", { level: 1, name: "Equipamentos" }),
    ).toBeVisible()
})
