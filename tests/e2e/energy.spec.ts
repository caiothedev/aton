import { expect, test, type Page } from "@playwright/test"
import { menuLink, SITE, signIn } from "./people.js"

const zone = "America/Sao_Paulo"
const DAY_MS = 24 * 3_600_000
/** Data no fuso da instalação, YYYY-MM-DD. */
const dateOf = (instant: number) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(instant)
const today = () => dateOf(Date.now())
const yesterday = () => dateOf(Date.now() - DAY_MS)

const chart = (page: Page, name: string) => page.getByRole("slider", { name })

test("a energia da tela é a que a API calcula", async ({ page }) => {
    const date = yesterday()
    await signIn(page, "ana", `${SITE}/solar?period=day&date=${date}`)
    const from = new Date(`${date}T00:00:00-03:00`)
    const response = await page.request.get(
        `/api/v1${SITE}/assets/solar_001/aggregates`,
        {
            params: {
                from: from.toISOString(),
                to: new Date(from.getTime() + DAY_MS).toISOString(),
                interval: "day",
            },
        },
    )
    const { items } = await response.json()
    const energy = new Intl.NumberFormat("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(items[0].measurements.energy_kwh)
    await expect(
        page.locator("dl > div").filter({ hasText: "Energia gerada" }),
    ).toContainText(`${energy} kWh`)
})

test("o gráfico é lido pelo teclado, pelo ponteiro e em tabela", async ({
    page,
}) => {
    await signIn(page, "ana", `${SITE}/battery?period=week&date=${today()}`)
    const soc = chart(page, "Estado de carga (SOC)")
    // Antes de a página ficar interativa, o foco não mostra nada.
    await expect(async () => {
        await soc.blur()
        // Depois do clique em "Entrar", o foco só aparece se houver uma tecla.
        await page.keyboard.press("Tab")
        await soc.focus()
        await expect(soc.getByText(/\d%$/)).toHaveCount(1, { timeout: 500 })
    }).toPass()
    const last = await soc.getAttribute("aria-valuetext")
    expect(last).toMatch(
        /^\d{2}\/\d{2}\/\d{4}, \d{2}:\d{2} a \d{2}:\d{2} \(BRT\), \d+,\d%$/,
    )
    await page.keyboard.press("ArrowLeft")
    await expect(soc).not.toHaveAttribute("aria-valuetext", last ?? "")
    await page.keyboard.press("End")
    await expect(soc).toHaveAttribute("aria-valuetext", last ?? "")
    // O tooltip mostra o mesmo valor que o leitor de tela ouve.
    const value = last?.split(", ").at(-1) ?? ""
    await expect(soc.getByText(value, { exact: true })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(soc.getByText(value, { exact: true })).toBeHidden()

    const power = chart(page, "Potência")
    await power.hover()
    await expect(power.getByText(/ kW$/)).toBeVisible()

    const count = Number(await soc.getAttribute("aria-valuemax"))
    await page.getByText("Ver em tabela: Estado de carga (SOC)").click()
    const table = page.getByRole("region", {
        name: "Tabela: Estado de carga (SOC)",
    })
    // Uma linha é o cabeçalho.
    await expect(table.getByRole("row")).toHaveCount(count + 1)
})

test("um período vazio leva à última leitura", async ({ page }) => {
    await signIn(page, "ana", `${SITE}/grid?period=day&date=2020-01-01`)
    await expect(
        page.getByRole("heading", { name: "Sem leituras neste período" }),
    ).toBeVisible()
    await page
        .getByRole("link", { name: "Ver o período da última leitura" })
        .click()
    await expect(chart(page, "Energia trocada com a rede")).toBeVisible()
    await expect(chart(page, "Tensão")).toBeVisible()
})

test("o período é escolhido por data e mantido entre as páginas", async ({
    page,
}) => {
    await signIn(page, "ana", `${SITE}/consumption`)
    await page.getByRole("link", { name: "Semana" }).click()
    await expect(page).toHaveURL(
        `${SITE}/consumption?period=week&date=${today()}`,
    )
    // O futuro não tem o que mostrar.
    await expect(
        page.getByRole("link", { name: "Próximo período" }),
    ).toBeHidden()
    await page.getByLabel("Até o dia").fill(yesterday())
    await page.getByRole("button", { name: "Ver período" }).click()
    const search = `?period=week&date=${yesterday()}`
    await expect(page).toHaveURL(`${SITE}/consumption${search}`)
    await (await menuLink(page, "Histórico")).click()
    await expect(page).toHaveURL(`${SITE}/history${search}`)
    await expect(chart(page, "De onde veio a energia")).toBeVisible()
    await page.getByRole("link", { name: "Próximo período" }).click()
    await expect(page.getByLabel("Até o dia")).toHaveValue(today())
})

test("uma instalação sem equipamentos explica o que falta", async ({
    page,
}) => {
    await signIn(page, "ana", "/organizations/org_001/sites/site_vazio/solar")
    await expect(page.getByText(/Nenhum painel ou inversor/)).toBeVisible()
})
