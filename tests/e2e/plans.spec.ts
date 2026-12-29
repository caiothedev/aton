import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"
import { planned } from "./battery.js"
import { menuLink, signIn } from "./people.js"

async function expectAccessible(page: Page) {
    await expect(page).toHaveTitle(/\| Aton$/)
    const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze()
    expect(violations).toEqual([])
    expect(
        await page.evaluate(
            () =>
                document.documentElement.scrollWidth -
                document.documentElement.clientWidth,
        ),
    ).toBe(0)
}

/** Abre a janela de uma decisão e a confirma. */
async function decide(page: Page, name: string) {
    const dialog = page.getByRole("dialog")
    await expect(async () => {
        if (!(await dialog.isVisible()))
            await page.getByRole("button", { name }).click({ timeout: 1_000 })
        await expect(dialog).toBeVisible({ timeout: 1_000 })
    }).toPass()
    await dialog.getByRole("button", { name }).click()
    await expect(dialog).toBeHidden()
}

test("um plano é explicado, aprovado e cancelado", async ({ page }, {
    project,
}) => {
    test.setTimeout(90_000)
    const site = `/organizations/${planned(project.name)}/sites/site_sunny_day`
    await signIn(page, "ana", site)
    await (await menuLink(page, "Planos")).click()
    await expect(page).toHaveURL(`${site}/plans`)
    await expect(async () => {
        await page.reload()
        await expect(
            page.getByRole("button", { name: "Aprovar plano" }),
        ).toBeVisible({ timeout: 2_000 })
    }).toPass()

    await expect(page.getByText(/^Recomendação simulada/)).toBeVisible()
    await expect(
        page.locator("dl > div").filter({ hasText: "Custo estimado" }),
    ).toContainText(/R\$\s\d+,\d{2}/)
    const steps = page.getByRole("table", { name: "Etapas do plano" })
    expect(await steps.getByRole("row").count()).toBeGreaterThan(2)
    for (const name of [
        "Estado de carga (SOC) planejado",
        "Previsão de geração solar",
        "Previsão de consumo",
    ])
        await expect(page.getByRole("slider", { name })).toBeVisible()
    await expectAccessible(page)
    await page.screenshot({
        path: test.info().outputPath("plan.png"),
        fullPage: true,
    })

    await decide(page, "Aprovar plano")
    await expect(
        page.getByRole("button", { name: "Aprovar plano" }),
    ).toHaveCount(0)
    const decided = page
        .getByRole("listitem")
        .filter({ has: page.getByRole("link", { name: /^Plano de/ }) })
    await expect(decided).toContainText("Aprovado")
    await decide(page, "Cancelar plano")
    await expect(decided).toContainText("Cancelado")

    await decided.getByRole("link").click()
    await expect(page).toHaveURL(/plan=/)
    await expect(steps).toBeVisible()
    await expect(
        page.getByRole("button", { name: "Cancelar plano" }),
    ).toHaveCount(0)
    await expectAccessible(page)
})

test("uma instalação incompleta diz o que falta", async ({ page }) => {
    await signIn(page, "ana", "/organizations/org_001/sites/site_vazio/plans")
    await expect(async () => {
        await page.reload()
        await expect(
            page.getByText("Cadastre a tarifa em vigor da instalação."),
        ).toBeVisible({ timeout: 2_000 })
    }).toPass()
    await expect(page.getByText("Cadastre a bateria.")).toBeVisible()
    await expectAccessible(page)
    await page.getByRole("link", { name: "Ver tarifas" }).click()
    await expect(page).toHaveURL(/site_vazio\/settings$/)
})
