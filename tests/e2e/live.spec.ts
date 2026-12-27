import AxeBuilder from "@axe-core/playwright"
import { expect, test } from "@playwright/test"
import { batteryOf, liveSite, report } from "./battery.js"
import { signIn, SITE } from "./people.js"

const siteOf = (project: string) =>
    `/organizations/org_001/sites/${liveSite(project)}`

test("o fluxo mostra as quatro fontes também em texto", async ({ page }) => {
    await signIn(page)
    const flow = page
        .getByRole("region")
        .or(page.locator("section"))
        .filter({
            has: page.getByRole("heading", { name: "Fluxo de energia" }),
        })
    const items = flow.getByRole("listitem")
    await expect(items).toHaveCount(4)
    await expect(items.nth(0)).toHaveText(
        /^Geração solar: (Gerando [\d,]+ kW|Sem geração)/,
    )
    await expect(items.nth(3)).toHaveText(/^Consumo: Consumindo [\d,]+ kW/)
})

test("leituras e alertas chegam sem recarregar a página", async ({ page }, {
    project,
}) => {
    test.setTimeout(60_000)
    const username = batteryOf(project.name)
    await report(username, { soc: 40, power: 2.1 })
    await signIn(page, "ana", siteOf(project.name))
    const battery = page.getByRole("article", { name: "battery_001" })
    await expect(battery).toContainText("40,0%")
    await expect(battery).toContainText("Carregando 2,10 kW")
    await expect(
        page.getByText("Nenhum alerta aberto nesta instalação."),
    ).toBeVisible()

    await report(username, { soc: 5, power: -0.64, temperature: 60 })
    await expect(battery).toContainText("5,0%")
    await expect(battery).toContainText("Descarregando 0,64 kW")
    await expect(battery).toContainText("Abaixo do mínimo de 10,0%")

    const alerts = page
        .getByRole("listitem")
        .filter({ hasText: /Aberto|Reconhecido|Resolvido/ })
    await expect(alerts).toHaveCount(2)
    // O crítico vem primeiro e é anunciado.
    await expect(alerts.nth(0)).toContainText(
        "Temperatura em 60,0 °C, acima do máximo de 45,0 °C",
    )
    await expect(page.locator("p[aria-live=assertive]")).toContainText(
        "Alerta crítico: Temperatura em 60,0 °C",
    )
    await expect(alerts.nth(1)).toContainText(
        "Estado de carga (SOC) em 5,0%, abaixo do mínimo de 10,0%",
    )
    const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze()
    expect(violations).toEqual([])

    // Tudo volta ao normal: o aviso some, e o crítico espera alguém vê-lo.
    await report(username, { soc: 50 })
    await expect(alerts).toHaveCount(1)
    await expect(alerts).toContainText("Resolvido, não reconhecido")
    await page.reload()
    await expect(alerts).toHaveCount(1)
    await alerts.getByRole("button", { name: /^Reconhecer/ }).click()
    await expect(alerts).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Alertas" })).toBeFocused()
})
