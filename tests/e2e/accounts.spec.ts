import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"
import { currentStack } from "../../scripts/lib/stack.mjs"
import { signIn } from "./people.js"

const { emailedTokens } = currentStack()
const PASSWORD = "uma senha bem longa"
const newEmail = () => `${crypto.randomUUID()}@example.com`

const problems: string[] = []
test.beforeEach(({ page }) => {
    problems.length = 0
    page.on("console", (message) => {
        if (message.type() === "error") problems.push(message.text())
    })
    page.on("pageerror", (error) => problems.push(error.message))
})

/** Endereço do link mais novo enviado a alguém. */
async function emailedLink(address: string, path: string) {
    let token: string | undefined
    await expect
        .poll(
            async () => (token = (await emailedTokens(address, path)).at(-1)),
            { timeout: 15_000 },
        )
        .toBeTruthy()
    return `${path}?token=${encodeURIComponent(token ?? "")}`
}

const title = (page: Page, name: string) =>
    page.getByRole("heading", { level: 1, name })

/** Acessível e sem passar da largura da tela. */
async function wellFormed(page: Page) {
    // Na troca de página, o título chega depois do conteúdo.
    await expect(page).toHaveTitle(/Aton/)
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

async function signUp(page: Page, email: string) {
    await page.getByLabel("Nome").fill("Davi")
    await page.getByLabel("E-mail").fill(email)
    await page.getByLabel("Senha").fill(PASSWORD)
    await page.getByRole("button", { name: "Criar conta" }).click()
}

test("quem cria a conta confirma o e-mail e cria a própria organização", async ({
    page,
}) => {
    test.setTimeout(60_000)
    const email = newEmail()
    await page.goto("/auth/sign-up")
    await signUp(page, email)
    await expect(title(page, "Confirme o seu e-mail")).toBeVisible()
    await wellFormed(page)
    const first = await emailedLink(email, "/auth/verify")
    await page.getByRole("button", { name: "Reenviar e-mail" }).click()
    await expect(page.getByText("E-mail reenviado.")).toBeVisible()

    await page.goto(first)
    await expect(title(page, "Confirmar e-mail")).toBeVisible()
    await wellFormed(page)
    await page.getByRole("button", { name: "Confirmar e-mail" }).click()
    await expect(page.getByText("E-mail confirmado.")).toBeVisible()
    await page.getByRole("main").getByText("Abrir o painel").click()
    await expect(
        title(page, "Você ainda não participa de uma organização"),
    ).toBeVisible()
    await wellFormed(page)

    await page.getByRole("button", { name: "Criar organização" }).click()
    const dialog = page.getByRole("dialog", { name: "Criar organização" })
    const id = `org_${crypto.randomUUID().slice(0, 8)}`
    await dialog.getByLabel("Nome").fill("Sítio do Davi")
    await dialog.getByLabel("Identificador").fill(id)
    await dialog.getByRole("button", { name: "Criar organização" }).click()
    await expect(page).toHaveURL(`/organizations/${id}`)
    await expect(title(page, "Nenhuma instalação cadastrada")).toBeVisible()
    await expect(
        page.getByRole("main").getByText("Sítio do Davi"),
    ).toBeVisible()
    expect(problems).toEqual([])
})

test("quem esqueceu a senha cria outra pelo link do e-mail", async ({
    page,
    browser,
}) => {
    test.setTimeout(60_000)
    const email = newEmail()
    await page.goto("/auth/sign-up")
    await signUp(page, email)
    await expect(title(page, "Confirme o seu e-mail")).toBeVisible()

    // Em outro aparelho.
    const other = await (await browser.newContext()).newPage()
    await other.goto("/auth/login")
    await other.getByRole("link", { name: "Esqueci a senha" }).click()
    await expect(title(other, "Esqueci a senha")).toBeVisible()
    await wellFormed(other)
    await other.getByLabel("E-mail").fill(email)
    await other.getByRole("button", { name: "Enviar link" }).click()
    await expect(
        other.getByText(`Se houver uma conta com ${email}`),
    ).toBeVisible()

    const link = await emailedLink(email, "/auth/reset")
    await other.goto(link)
    await wellFormed(other)
    await other.getByLabel("Nova senha").fill("outra senha bem longa")
    await other.getByRole("button", { name: "Salvar nova senha" }).click()
    await expect(other.getByText("Senha trocada.")).toBeVisible()
    await other.getByRole("link", { name: "Entrar com a nova senha" }).click()
    await other.getByLabel("E-mail").fill(email)
    await other.getByLabel("Senha").fill("outra senha bem longa")
    await other.getByRole("button", { name: "Entrar" }).click()
    // O link também provou que o e-mail é da pessoa.
    await expect(
        title(other, "Você ainda não participa de uma organização"),
    ).toBeVisible()

    await other.goto(link)
    await other.getByLabel("Nova senha").fill("mais uma senha longa")
    await other.getByRole("button", { name: "Salvar nova senha" }).click()
    await expect(other.getByText("Este link não vale mais")).toBeVisible()
    await other.context().close()
    expect(problems).toEqual([])
})

test("um convite leva quem não tem conta até a organização", async ({
    page,
    browser,
}, { project }) => {
    test.setTimeout(90_000)
    const email = newEmail()
    const settings = "/organizations/org_002/settings"
    await signIn(page, "ana", settings)
    await page.getByRole("button", { name: "Convidar" }).click()
    const dialog = page.getByRole("dialog", { name: "Convidar por e-mail" })
    await dialog.getByLabel("E-mail").fill(email)
    await dialog.getByLabel("Papel").selectOption("operator")
    await dialog.getByRole("button", { name: "Enviar convite" }).click()
    const row = page.getByRole("row").filter({ hasText: email })
    await expect(row).toContainText("Aguardando resposta")
    await wellFormed(page)

    const context = await browser.newContext({
        viewport: project.use.viewport ?? null,
    })
    const guest = await context.newPage()
    await guest.goto(await emailedLink(email, "/invitations"))
    await expect(title(guest, "Entrar")).toBeVisible()
    await guest
        .getByRole("main")
        .getByRole("link", { name: "Criar conta" })
        .click()
    await signUp(guest, email)
    await expect(title(guest, "Convite para")).toBeVisible()
    await expect(guest.getByText("como operador")).toBeVisible()
    await wellFormed(guest)
    await guest.getByRole("button", { name: "Aceitar convite" }).click()
    await expect(guest).toHaveURL("/organizations/org_002")
    await context.close()

    await page.reload()
    await expect(row).toContainText("Operador")
    await expect(row).not.toContainText("Aguardando resposta")
    // Limpa para os outros testes desta organização.
    await row.getByRole("button", { name: /^Remover/ }).click()
    await page
        .getByRole("dialog")
        .getByRole("button", { name: "Remover membro" })
        .click()
    await expect(row).toHaveCount(0)

    await page.goto("/invitations?token=nenhum")
    await expect(title(page, "Este convite não vale mais")).toBeVisible()
    expect(problems).toEqual([])
})

test("o cabeçalho não convida a entrar quem já entrou", async ({ page }, {
    project,
}) => {
    const links = async (path: string) => {
        await page.goto(path)
        const header = page.getByRole("banner")
        if (project.name === "compact")
            await header.getByRole("button", { name: "Menu" }).click()
        await expect(
            header.getByRole("link", { name: "Sobre" }).last(),
        ).toBeVisible()
        const visible = []
        for (const name of ["Criar conta", "Entrar", "Abrir painel"])
            if (
                await header
                    .getByRole("link", { name })
                    .filter({ visible: true })
                    .count()
            )
                visible.push(name)
        return visible
    }
    expect(await links("/about")).toEqual(["Criar conta", "Entrar"])
    await signIn(page, "ana", "/organizations/org_001/settings")
    expect(await links("/about")).toEqual(["Abrir painel"])
    expect(await links("/auth/forgot")).toEqual(["Abrir painel"])
    expect(await links("/organizations/org_001/settings")).toEqual([])
})
