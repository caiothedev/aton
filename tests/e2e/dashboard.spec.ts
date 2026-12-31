import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"
import {
    menuLink,
    navigation,
    overviewReady,
    SITE,
    signIn,
    submitLogin,
} from "./people.js"

/** Endereço do dashboard, a origem que ele aceita. */
const WEB = `http://localhost:${process.env.WEB_PORT}`

/** O link do topo da página inicial, que o cabeçalho e o fim dela repetem. */
const callToAction = (page: Page, name: string) =>
    page.getByRole("main").getByRole("link", { name }).first()

const problems: string[] = []
test.beforeEach(({ page }) => {
    problems.length = 0
    // Inclui o que a política de segurança bloqueia e erros de hidratação.
    page.on("console", (message) => {
        if (message.type() === "error") problems.push(message.text())
    })
    page.on("pageerror", (error) => problems.push(error.message))
})

test.describe("páginas", () => {
    const pages = {
        "Visão geral": SITE,
        Alertas: `${SITE}/alerts`,
        "Geração solar": `${SITE}/solar`,
        Bateria: `${SITE}/battery`,
        Consumo: `${SITE}/consumption`,
        "Rede elétrica": `${SITE}/grid`,
        Histórico: `${SITE}/history`,
        Equipamentos: `${SITE}/assets`,
        "Saúde do sistema": "/organizations/org_001/health",
        Organização: "/organizations/org_001/settings",
    }

    test("são navegáveis, acessíveis e cabem na tela", async ({ page }) => {
        // São muitas páginas, cada uma com a verificação de acessibilidade.
        test.setTimeout(90_000)
        await signIn(page)
        for (const [title, url] of Object.entries(pages)) {
            await (await menuLink(page, title)).click()
            await expect(page).toHaveURL(url)
            await expect(
                page.getByRole("heading", { level: 1, name: title }),
            ).toBeVisible()
            await expect(page).toHaveTitle(`${title} | Aton`)
            await expect(await menuLink(page, title)).toHaveAttribute(
                "aria-current",
                "page",
            )
            // Fecha "Mais", que cobriria a página.
            await page.keyboard.press("Escape")

            const { violations } = await new AxeBuilder({ page })
                .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
                .analyze()
            expect(violations, title).toEqual([])
            const overflow = await page.evaluate(
                () =>
                    document.documentElement.scrollWidth -
                    document.documentElement.clientWidth,
            )
            expect(overflow, title).toBe(0)
        }
        expect(problems).toEqual([])
    })

    test("mostram o estado que a API informa, com unidade e atualidade", async ({
        page,
    }) => {
        await signIn(page)
        const response = await page.request.get(
            `/api/v1${SITE}/assets/battery_001/state`,
        )
        const { measurements } = await response.json()
        const soc = new Intl.NumberFormat("pt-BR", {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
        }).format(measurements.soc_percent)
        const battery = page
            .getByRole("listitem")
            .filter({ hasText: "battery_001Bateria" })
        await expect(battery).toContainText(`${soc}%`)
        await expect(battery).toContainText(
            /(Atualizado|Última leitura) há \d+ (s|min)/,
        )
        await expect(
            page.getByText("Agora, no fuso America/Sao_Paulo"),
        ).toBeVisible()
        await expect(page.getByText("Dados simulados")).toBeVisible()
    })

    test("o que não existe ou não é acessível leva a uma explicação", async ({
        page,
    }) => {
        await signIn(page)
        for (const path of ["/organizations/outra", "/organizations/A!"]) {
            await page.goto(path)
            await expect(
                page.getByRole("heading", { name: "Página não encontrada" }),
            ).toBeVisible()
        }
    })
})

test("a troca de instalação funciona pelo teclado e é lembrada", async ({
    page,
}) => {
    await signIn(page)
    const trigger = page.getByRole("button", { name: /Trocar de instalação/ })
    await trigger.focus()
    await page.keyboard.press("Enter")
    const empty = page.getByRole("link", { name: "Galpão" })
    await expect(empty).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(empty).toBeHidden()
    await expect(trigger).toBeFocused()

    await page.keyboard.press("Enter")
    // É a última instalação da lista.
    const sites = page.locator('#site-picker a[href*="/sites/"]')
    for (let n = await sites.count(); n > 0; n--)
        await page.keyboard.press("Tab")
    await expect(empty).toBeFocused()
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL("/organizations/org_001/sites/site_vazio")
    await expect(empty).toBeHidden()
    await expect(
        page.getByRole("heading", { name: "Nenhum equipamento cadastrado" }),
    ).toBeVisible()

    // Passar pela organização não volta para a primeira instalação.
    await (await menuLink(page, "Organização")).click()
    await expect(page).toHaveURL("/organizations/org_001/settings")
    await (await menuLink(page, "Visão geral")).click()
    await expect(page).toHaveURL("/organizations/org_001/sites/site_vazio")

    await trigger.click()
    await page.getByRole("link", { name: "Outra fazenda" }).click()
    await expect(
        page.getByRole("heading", { name: "Nenhuma instalação cadastrada" }),
    ).toBeVisible()
})

test("na navegação recolhida, o rótulo só aparece no foco ou no ponteiro", async ({
    page,
}, { project }) => {
    test.skip(project.name !== "medium", "só a largura média recolhe")
    await signIn(page)
    const link = navigation(page).getByRole("link", { name: "Equipamentos" })
    const label = link.locator("span")
    await expect(label).toHaveCSS("opacity", "0")
    await link.hover()
    await expect(label).toHaveCSS("opacity", "1")
    await page.mouse.move(400, 400)
    await expect(label).toHaveCSS("opacity", "0")
    // Sem uma tecla antes, o navegador não mostra o foco: o último gesto foi o ponteiro.
    await page.keyboard.press("Tab")
    await link.focus()
    await expect(label).toHaveCSS("opacity", "1")
})

test.describe("sessão", () => {
    test("os tokens não chegam ao navegador", async ({ page, context }) => {
        await signIn(page)
        const cookies = await context.cookies(WEB)
        expect(cookies.map(({ name }) => name)).toEqual(["aton_session"])
        expect(cookies[0]).toMatchObject({ httpOnly: true, sameSite: "Lax" })
        expect(await page.evaluate(() => localStorage.length)).toBe(0)
        // Um JWT começa com {" em base64.
        expect(cookies[0]?.value).not.toContain("eyJ")
        expect(await page.content()).not.toMatch(/eyJ[\w-]+\.eyJ/)
    })

    test("sair encerra a sessão", async ({ page, context }) => {
        await signIn(page)
        await overviewReady(page)
        const [cookie] = await context.cookies(WEB)
        await page.getByRole("button", { name: "Sair" }).click()
        await expect(
            page.getByRole("heading", { name: "Entrar" }),
        ).toBeVisible()
        const response = await context.request.get("/api/v1/me", {
            headers: { cookie: `aton_session=${cookie?.value}` },
        })
        expect(response.status()).toBe(401)
        expect(problems).toEqual([])
    })

    test("o tempo real recusado não atrapalha a saída", async ({ page }) => {
        await signIn(page)
        await overviewReady(page)
        // A sessão já acabou, mas a resposta demora e a página continua viva.
        await page.route("**/auth/logout", async (route) => {
            const response = await route.fetch({ maxRedirects: 0 })
            await new Promise((resolve) => setTimeout(resolve, 1_500))
            await route.fulfill({ response }).catch(() => {})
        })
        // Como quem alterna de aba enquanto espera.
        await page.evaluate(() =>
            setInterval(
                () => document.dispatchEvent(new Event("visibilitychange")),
                200,
            ),
        )
        await page.getByRole("button", { name: "Sair" }).click()
        await expect(
            page.getByRole("heading", { name: "Entrar" }),
        ).toBeVisible()
        expect(problems).toEqual([])
    })

    test("quando acaba no meio do uso, o login volta à página pedida", async ({
        page,
        context,
    }) => {
        await signIn(page)
        // Recusado, o tempo real também levaria ao login, mas desta página.
        await overviewReady(page)
        const link = await menuLink(page, "Equipamentos")
        await context.clearCookies()
        await link.click()
        await submitLogin(page, "ana")
        await expect(page).toHaveURL(`${SITE}/assets`)
    })

    test("quando acaba com a página aberta, ela leva ao login sozinha", async ({
        page,
        context,
    }) => {
        await signIn(page)
        await overviewReady(page)
        await context.clearCookies()
        // Como ao voltar para a aba, que abre outra conexão.
        await page.evaluate(() =>
            document.dispatchEvent(new Event("visibilitychange")),
        )
        await submitLogin(page, "ana")
        await expect(page).toHaveURL(SITE)
    })

    test("quem não participa de nada vê o próprio ID", async ({ page }) => {
        await page.goto("/auth/login")
        await submitLogin(page, "bruno")
        await expect(page).toHaveURL("/")
        const me = await (await page.request.get("/api/v1/me")).json()
        await expect(page.getByText(me.id)).toBeVisible()
    })

    test("a senha errada é explicada, e o e-mail continua lá", async ({
        page,
    }) => {
        await page.goto(SITE)
        await page.getByLabel("E-mail").fill("ninguem@example.com")
        await page.getByLabel("Senha").fill("uma senha qualquer")
        await page.getByRole("button", { name: "Entrar" }).click()
        await expect(
            page.getByText("E-mail ou senha incorretos."),
        ).toBeVisible()
        await expect(page.getByLabel("E-mail")).toHaveValue(
            "ninguem@example.com",
        )
        await submitLogin(page, "ana")
        await expect(page).toHaveURL(SITE)
        expect(problems).toEqual([])
    })

    test("quem cria uma conta já entra, e o e-mail não se repete", async ({
        page,
        context,
    }) => {
        const email = `${crypto.randomUUID()}@example.com`
        const create = async () => {
            await page.goto("/")
            await callToAction(page, "Criar conta").click()
            await page.getByLabel("Nome").fill("Davi")
            await page.getByLabel("E-mail").fill(email)
            await page.getByLabel("Senha").fill("uma senha bem longa")
            const { violations } = await new AxeBuilder({ page })
                .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
                .analyze()
            expect(violations).toEqual([])
            await page.getByRole("button", { name: "Criar conta" }).click()
        }
        await create()
        await expect(
            page.getByRole("heading", {
                name: "Confirme o seu e-mail",
            }),
        ).toBeVisible()
        await context.clearCookies()
        await create()
        await expect(
            page.getByText("Já existe uma conta com este e-mail."),
        ).toBeVisible()
        expect(problems).toEqual([])
    })
})

test.describe("repasse à API", () => {
    test("envios de outro site são recusados", async ({ page }) => {
        await signIn(page)
        const rename = (origin: string) =>
            page.request.patch("/api/v1/organizations/org_002", {
                headers: { origin },
                data: { name: "Outra fazenda" },
            })
        expect((await rename("http://outro.test")).status()).toBe(403)
        expect((await rename(WEB)).status()).toBe(200)
    })

    test("o tempo real chega sem ficar retido", async ({ page }) => {
        await signIn(page)
        const events = await page.evaluate(
            (url) =>
                new Promise<string[]>((resolve, reject) => {
                    const seen: string[] = []
                    const source = new EventSource(url)
                    source.addEventListener("state", () => seen.push("state"))
                    source.addEventListener("ready", () => {
                        source.close()
                        resolve(seen)
                    })
                    setTimeout(() => reject(new Error("sem eventos")), 5_000)
                }),
            `/api/v1${SITE}/stream`,
        )
        expect(events).toEqual(["state", "state", "state", "state"])
    })
})

test("a página inicial apresenta o produto e leva ao painel quem já entrou", async ({
    page,
}) => {
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    for (const name of ["O que você acompanha", "O que vira alerta"])
        await expect(page.getByRole("heading", { name })).toBeVisible()
    const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze()
    expect(violations).toEqual([])
    const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)

    await callToAction(page, "Entrar").click()
    await submitLogin(page, "ana")
    // Abre a primeira instalação, seja qual for: outros testes também as cadastram.
    const firstSite = /\/organizations\/org_001\/sites\/\w+$/
    await expect(page).toHaveURL(firstSite)
    await page.goto("/")
    await expect(page).toHaveURL(firstSite)
    expect(problems).toEqual([])
})

test("o cabeçalho não empurra nada para fora da tela", async ({ page }) => {
    await page.goto("/auth/login")
    const overflow = await page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight,
    )
    expect(overflow).toBe(0)
    await signIn(page)
    await overviewReady(page)
    await expect(page.getByRole("button", { name: "Sair" })).toBeInViewport({
        ratio: 1,
    })
})

test("a imagem de compartilhamento existe no endereço público", async ({
    page,
}) => {
    await page.goto("/auth/login")
    const url = await page
        .locator('meta[property="og:image"]')
        .getAttribute("content")
    expect(url).toContain(`${WEB}/opengraph-image`)
    const image = await page.request.get(String(url))
    expect(image.headers()["content-type"]).toBe("image/png")
})
