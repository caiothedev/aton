import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"
import { monitored, operations, report } from "./battery.js"
import { menuLink, signIn, submitLogin } from "./people.js"

const siteOf = (project: string) =>
    `/organizations/${operations(project)}/sites/site_ops`
const settingsOf = (project: string) =>
    `/organizations/${operations(project)}/settings`

const dialog = (page: Page) => page.getByRole("dialog")
/** Abre uma janela. Antes de a página ficar interativa, o clique não faz nada. */
async function open(page: Page, name: string | RegExp) {
    await expect(async () => {
        if (!(await dialog(page).isVisible()))
            await page.getByRole("button", { name }).click({ timeout: 1_000 })
        await expect(dialog(page)).toBeVisible({ timeout: 1_000 })
    }).toPass()
    return dialog(page)
}

async function expectAccessible(page: Page) {
    // Ao atualizar a página, o título some por um instante.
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

test("um equipamento é cadastrado, recebe credencial e a perde", async ({
    page,
}, { project }) => {
    test.setTimeout(90_000)
    const site = siteOf(project.name)
    await signIn(page, "ana", `${site}/assets`)
    const form = await open(page, "Cadastrar equipamento")
    await expectAccessible(page)
    await form.getByLabel("Tipo").selectOption({ label: "Bateria" })
    await form.getByLabel("Nome").fill("Bateria nova")
    await form.getByLabel("Identificador").fill("battery_009")
    await form.getByLabel("SOC mínimo").fill("90")
    await form.getByLabel("SOC máximo").fill("20")
    await form.getByRole("button", { name: "Cadastrar equipamento" }).click()
    await expect(form.getByRole("alert")).toContainText(
        "O SOC mínimo precisa ser menor que o máximo.",
    )
    await form.getByLabel("SOC mínimo").fill("10")
    await form.getByLabel("SOC máximo").fill("95")
    await form.getByRole("button", { name: "Cadastrar equipamento" }).click()
    await expect(page).toHaveURL(`${site}/assets/battery_009`)
    await expect(
        page.getByRole("heading", { level: 1, name: "Bateria nova" }),
    ).toBeVisible()
    await expect(page.getByText("Sem credencial")).toBeVisible()
    await expectAccessible(page)

    const issue = async (name: string) => {
        await (await open(page, name)).getByRole("button", { name }).click()
        await expect(
            page.getByRole("heading", { name: "Guarde a credencial agora" }),
        ).toBeVisible()
        const password = await dialog(page)
            .getByText(/^[\w-]{32}$/)
            .innerText()
        await dialog(page)
            .getByRole("button", { name: "Já guardei a senha" })
            .click()
        await expect(dialog(page)).toBeHidden()
        await expect(page.getByText(/^Credencial ativa desde/)).toBeVisible()
        // A senha sai junto com a janela, no fim da animação.
        await expect
            .poll(() => page.content().then((html) => html.includes(password)))
            .toBe(false)
        return password
    }
    const username = `${operations(project.name)}/site_ops/battery_009`
    const first = await issue("Emitir credencial")
    await report(username, { soc: 42 }, first)
    await expect(async () => {
        await page.reload()
        await expect(page.getByText("42,0% · Em repouso")).toBeVisible({
            timeout: 1_000,
        })
    }).toPass()

    const second = await issue("Trocar credencial")
    await expect(report(username, {}, first)).rejects.toThrow()
    await report(username, {}, second)

    await (
        await open(page, "Revogar credencial")
    )
        .getByRole("button", { name: "Revogar credencial" })
        .click()
    await expect(page.getByText(/^Credencial revogada desde/)).toBeVisible()
    await expect(report(username, {}, second)).rejects.toThrow()

    const edit = await open(page, "Editar equipamento")
    await expect(edit.getByLabel("SOC máximo")).toHaveValue("95")
    await edit.getByLabel("Nome").fill("Bateria do galpão")
    await edit.getByLabel("SOC máximo").fill("")
    await edit.getByRole("button", { name: "Salvar equipamento" }).click()
    await expect(
        page.getByRole("heading", { level: 1, name: "Bateria do galpão" }),
    ).toBeVisible()
    await expect(
        page.locator("dl > div").filter({ hasText: "SOC máximo" }),
    ).toContainText("Não definido")
    // O foco volta para quem abriu a janela.
    await expect(
        page.getByRole("button", { name: "Editar equipamento" }),
    ).toBeFocused()
})

test("tarifas são cadastradas, editadas e removidas", async ({ page }, {
    project,
}) => {
    await signIn(page, "ana", settingsOf(project.name))
    await page.getByRole("link", { name: "site_ops" }).click()
    await expect(page.getByText("Nenhuma tarifa cadastrada.")).toBeVisible()
    const form = await open(page, "Cadastrar tarifa")
    await form.getByLabel("Nome").fill("Branca")
    await form.getByLabel("Preço de compra").fill("0.75")
    await form.getByLabel("Preço de venda").fill("0.4")
    const add = form.getByRole("button", { name: /^Adicionar período/ })
    for (const [index, start, end] of [
        [1, "18:00", "21:00"],
        [2, "20:00", "00:00"],
    ] as const) {
        await add.click()
        const period = form.getByRole("group", { name: `Período ${index}` })
        await period.getByLabel("Nome do período").fill(`P${index}`)
        await period.getByLabel("Início").fill(start)
        await period.getByLabel("Fim").fill(end)
        await period.getByLabel("Preço de compra").fill("1.2")
    }
    await expectAccessible(page)
    await form.getByRole("button", { name: "Cadastrar tarifa" }).click()
    await expect(form.getByRole("alert")).toContainText("P1 e P2 se sobrepõem.")
    await form
        .getByRole("group", { name: "Período 2" })
        .getByLabel("Início")
        .fill("21:00")
    await form.getByRole("button", { name: "Cadastrar tarifa" }).click()
    const tariff = page.getByRole("listitem").filter({ hasText: "Branca" })
    await expect(tariff).toContainText("Em vigor")
    await expect(tariff).toContainText("R$ 0,75/kWh")
    await expect(tariff).toContainText("P2: seg. a sex., 21:00 às 24:00")
    await expectAccessible(page)

    const edit = await open(page, /^Editar ?: tarifa/)
    await edit.getByRole("button", { name: "Remover período 1" }).click()
    await edit.getByRole("button", { name: "Salvar tarifa" }).click()
    await expect(tariff).not.toContainText("P1")
    await expect(tariff).toContainText("P2")
    await (
        await open(page, /^Remover ?: tarifa/)
    )
        .getByRole("button", { name: "Remover tarifa" })
        .click()
    await expect(page.getByText("Nenhuma tarifa cadastrada.")).toBeVisible()
})

test("cada papel vê só as ações que pode executar", async ({ page, browser }, {
    project,
}) => {
    test.setTimeout(90_000)
    const context = await browser.newContext({
        ...(project.use.viewport && { viewport: project.use.viewport }),
        baseURL: String(project.use.baseURL),
    })
    const carla = await context.newPage()
    await carla.goto("/auth/login")
    await submitLogin(carla, "carla")
    await carla.waitForURL((url) => !url.pathname.startsWith("/auth/"))
    const { id } = await (await carla.request.get("/api/v1/me")).json()

    const settings = settingsOf(project.name)
    await signIn(page, "ana", settings)
    const include = await open(page, "Incluir membro")
    await include.getByLabel("ID da pessoa").fill(id)
    await include.getByLabel("Papel").selectOption({ label: "Leitor" })
    await include.getByRole("button", { name: "Incluir membro" }).click()
    const member = page.getByRole("row").filter({ hasText: "Carla" })
    await expect(member).toContainText("Leitor")
    await expectAccessible(page)

    const actions = carla.getByRole("main").getByRole("button", {
        name: /Cadastrar|Editar|credencial|Incluir|Trocar|Remover|Renomear|Reconhecer/,
    })
    for (const path of [
        settings,
        `${siteOf(project.name)}/settings`,
        `${siteOf(project.name)}/assets`,
        `${siteOf(project.name)}/assets/battery_002`,
        `${siteOf(project.name)}/alerts?view=history`,
    ]) {
        await carla.goto(path)
        await expect(carla.getByRole("heading", { level: 1 })).toBeVisible()
        await expect(actions, path).toHaveCount(0)
    }
    await carla.goto(`${settings}/audit`)
    await expect(
        carla.getByText(/^Só proprietários e administradores veem/),
    ).toBeVisible()

    const role = await open(page, /^Trocar papel ?: Carla/)
    await role.getByLabel("Papel").selectOption({ label: "Administrador" })
    await role.getByRole("button", { name: "Trocar papel" }).click()
    await expect(member).toContainText("Administrador")
    await carla.goto(settings)
    // Administradores não mexem em proprietários.
    const owner = carla.getByRole("row").filter({ hasText: "Ana" })
    await expect(owner).toContainText("Proprietário")
    await expect(owner.getByRole("button")).toHaveCount(0)
    await expect(
        carla.getByRole("button", { name: "Incluir membro" }),
    ).toBeVisible()
    await (
        await open(carla, "Sair da organização")
    )
        .getByRole("button", { name: "Sair da organização" })
        .click()
    await expect(dialog(carla)).toBeHidden()
    await carla.goto(settings)
    await expect(
        carla.getByRole("heading", { name: "Página não encontrada" }),
    ).toBeVisible()
    await context.close()

    // A organização não fica sem dono.
    const leave = await open(page, "Sair da organização")
    await leave.getByRole("button", { name: "Sair da organização" }).click()
    await expect(leave.getByRole("alert")).toContainText(
        "A organização precisa de ao menos um proprietário",
    )
    await page.keyboard.press("Escape")
    await expect(dialog(page)).toBeHidden()

    await page.getByRole("link", { name: "Ver quem alterou o quê" }).click()
    const added = page
        .getByRole("listitem")
        .filter({ hasText: "Membro criado" })
        .filter({ hasText: id })
    await expect(added).toContainText("Ana Demonstração")
    await added.getByText("Ver o que mudou").click()
    await expect(added).toContainText("Papel: Leitor")
    await expectAccessible(page)
})

test("alertas pendentes chegam ao vivo e ficam no histórico", async ({ page }, {
    project,
}) => {
    test.setTimeout(60_000)
    const username = monitored(project.name)
    const site = siteOf(project.name)
    await signIn(page, "ana", site)
    const response = await page.request.patch(
        `/api/v1${site}/assets/battery_002`,
        {
            headers: { origin: new URL(page.url()).origin },
            data: { configuration: { max_temperature_c: 45 } },
        },
    )
    expect(response.status()).toBe(200)
    await (await menuLink(page, "Alertas")).click()
    await expect(
        page.getByText("Nenhum alerta aberto nesta instalação."),
    ).toBeVisible()
    await report(username, { temperature: 60 })
    const alert = page.getByRole("listitem").filter({ hasText: "60,0 °C" })
    await expect(alert).toContainText("Crítico")
    await expectAccessible(page)
    await alert.getByRole("button", { name: /^Reconhecer/ }).click()
    await expect(alert).toContainText("Reconhecido")
    await report(username, { temperature: 30 })
    await expect(alert).toHaveCount(0)

    await page
        .getByRole("group", { name: "Quais alertas" })
        .getByRole("link", { name: "Histórico" })
        .click()
    await expect(page).toHaveURL(/view=history/)
    await expect(alert).toContainText(/Resolvido depois de \d+ s/)
    await expect(alert).toContainText("Reconhecido por Ana Demonstração")
    await expectAccessible(page)
    await page.getByRole("link", { name: "Informativo" }).click()
    await expect(page.getByText("Nenhum alerta registrado.")).toBeVisible()
})
