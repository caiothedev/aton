import { expect, test, type Page } from "@playwright/test"
import { menuLink, overviewReady, signIn, SITE } from "./people.js"

const skeleton = (page: Page) =>
    page.getByRole("status", { name: "Carregando" })

/**
 * Espera o prefetch completo de uma página: é ele que traz o skeleton. Sem ele, o Next
 * só mostra algo quando a navegação responde. Chame antes de o link aparecer.
 */
async function prefetched(page: Page, path: string) {
    const response = await page.waitForResponse((response) => {
        const headers = response.request().headers()
        return (
            new URL(response.url()).pathname === path &&
            Boolean(headers["next-router-prefetch"]) &&
            !headers["next-router-segment-prefetch"]
        )
    })
    await response.finished()
}

/** Segura as respostas de navegação até `release`, sem segurar o prefetch. */
async function hold(page: Page) {
    let release = () => {}
    const released = new Promise<void>((resolve) => (release = resolve))
    await page.route("**/organizations/**", async (route) => {
        const headers = route.request().headers()
        if (headers["rsc"] && !headers["next-router-prefetch"]) await released
        await route.continue()
    })
    return release
}

test("abrir uma página mostra um skeleton, sem texto", async ({ page }) => {
    const ready = prefetched(page, `${SITE}/solar`)
    await signIn(page)
    await overviewReady(page)
    const link = await menuLink(page, "Geração solar")
    await ready
    const release = await hold(page)
    await link.click()
    await expect(skeleton(page)).toBeVisible()
    await expect(skeleton(page)).toHaveText("")
    await page.screenshot({ path: test.info().outputPath("skeleton.png") })
    release()
    await expect(
        page.getByRole("heading", { name: "Geração solar", level: 1 }),
    ).toBeVisible()
    await expect(skeleton(page)).toHaveCount(0)
})

test("trocar o período mantém os dados e gira no controle", async ({
    page,
}) => {
    await signIn(page, "ana", `${SITE}/solar`)
    const title = page.getByRole("heading", { name: "Geração solar", level: 1 })
    await expect(title).toBeVisible()
    const week = page.getByRole("link", { name: "Semana" })
    const show = page.getByRole("button", { name: "Ver período" })
    const width = (await week.boundingBox())?.width
    const release = await hold(page)
    await week.click()
    await expect(week.locator(".animate-spin")).toBeVisible()
    expect((await week.boundingBox())?.width).toBe(width)
    await expect(title).toBeVisible()
    await expect(skeleton(page)).toHaveCount(0)
    await page.screenshot({ path: test.info().outputPath("period.png") })
    release()
    await expect(page.locator(".animate-spin")).toHaveCount(0)
    await expect(week).toHaveAttribute("aria-current", "true")

    await page.unrouteAll({ behavior: "wait" })
    const releaseDate = await hold(page)
    await page.getByLabel("Até o dia").fill("2026-01-10")
    await show.click()
    await expect(show).toHaveAttribute("aria-busy", "true")
    releaseDate()
    await expect(show).toBeEnabled()
})

test("a janela surge, some e recomeça vazia", async ({ page }) => {
    await signIn(page, "ana", `${SITE}/assets`)
    const open = page.getByRole("button", { name: "Cadastrar equipamento" })
    const dialog = page.getByRole("dialog")
    await open.click()
    await expect(dialog).toHaveCSS("opacity", "1")
    await page.screenshot({ path: test.info().outputPath("dialog.png") })
    await dialog.getByLabel("Nome", { exact: true }).fill("Rascunho")
    await dialog.getByRole("button", { name: "Cancelar" }).click()
    await expect(dialog).toBeHidden()
    await expect(open).toBeFocused()
    await open.click()
    await expect(dialog.getByLabel("Nome", { exact: true })).toHaveValue("")
})

test("os menus surgem e somem sem sair da página", async ({ page }, {
    project,
}) => {
    await signIn(page)
    await overviewReady(page)
    const compact = project.name === "compact"
    const button = page.getByRole("button", {
        name: compact ? "Mais" : /^Trocar de instalação/,
    })
    const menu = page.locator(compact ? "#more-pages" : "#site-picker")
    await expect(menu).toBeHidden()
    await expect(menu).toHaveCSS("display", "block")
    /** Se a opacidade passa por um valor intermediário depois de `act`. */
    const fades = async (act: () => Promise<void>) => {
        const seen = menu.evaluate(
            (element) =>
                new Promise<boolean>((resolve) => {
                    const end = performance.now() + 2_000
                    const look = () => {
                        const opacity = Number(
                            getComputedStyle(element).opacity,
                        )
                        if (opacity > 0 && opacity < 1) return resolve(true)
                        if (performance.now() > end) return resolve(false)
                        requestAnimationFrame(look)
                    }
                    look()
                }),
        )
        await act()
        return seen
    }
    expect(await fades(() => button.click())).toBe(true)
    await expect(menu).toHaveCSS("opacity", "1")
    expect(await fades(() => page.keyboard.press("Escape"))).toBe(true)
    await expect(menu).toBeHidden()
})
