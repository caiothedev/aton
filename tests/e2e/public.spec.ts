import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"

const WEB = `http://localhost:${process.env.WEB_PORT}`

const problems: string[] = []
test.beforeEach(({ page }) => {
    problems.length = 0
    page.on("console", (message) => {
        if (message.type() === "error") problems.push(message.text())
    })
    page.on("pageerror", (error) => problems.push(error.message))
})

/** Nome no rodapé, endereço e título da aba. */
const pages = [
    ["Sobre", "/about", "Sobre"],
    ["MCP", "/mcp", "MCP"],
    ["Download", "/download", "Download"],
    ["Termos de Uso", "/terms", "Termos de Uso"],
    ["Política de Privacidade", "/privacy", "Política de Privacidade"],
    ["Central de Ajuda", "/help", "Central de Ajuda"],
] as const

for (const [name, path, title] of pages)
    test(`${name} abre sem conta, é acessível e cabe na tela`, async ({
        page,
    }) => {
        await page.goto("/")
        await page
            .getByRole("contentinfo")
            .getByRole("link", { name, exact: true })
            .click()
        await expect(page).toHaveURL(path)
        await expect(page).toHaveTitle(`${title} | Aton`)
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1)
        // Sem isto, os buscadores a tratariam como cópia da página inicial.
        await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
            "href",
            `${WEB}${path}`,
        )

        const { violations } = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
            .analyze()
        expect(violations).toEqual([])
        const overflow = await page.evaluate(
            () =>
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
        )
        expect(overflow).toBe(0)
        expect(problems).toEqual([])
    })

test("a ajuda abre as respostas pelo teclado", async ({ page }) => {
    await page.goto("/help")
    const answer = page.getByText("Falta alguém incluir você")
    await expect(answer).toBeHidden()
    await page
        .locator("summary")
        .filter({ hasText: "Criei a conta e não vejo nenhum dado" })
        .press("Enter")
    await expect(answer).toBeVisible()

    await page
        .getByRole("navigation", { name: "Nesta página" })
        .getByRole("link", { name: "Alertas" })
        .click()
    await expect(page.getByRole("heading", { name: "Alertas" })).toBeInViewport(
        { ratio: 1 },
    )
    expect(problems).toEqual([])
})

test("o sitemap lista as páginas públicas", async ({ request }) => {
    const sitemap = await (await request.get("/sitemap.xml")).text()
    for (const [, path] of pages)
        expect(sitemap).toContain(`<loc>${WEB}${path}</loc>`)
})
