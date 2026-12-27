import { expect, type Page } from "@playwright/test"
import { currentStack } from "../../scripts/lib/stack.mjs"

const password = currentStack().read("KEYCLOAK_DEMO_PASSWORD")

export const SITE = "/organizations/org_001/sites/site_sunny_day"

/** A navegação visível: a lateral ou, nas telas compactas, a barra inferior. */
export const navigation = (page: Page) =>
    page.getByRole("navigation", { name: "Principal" })

/** Link do menu. Nas telas compactas, abre "Mais" se ele estiver lá. */
export async function menuLink(page: Page, name: string) {
    // Antes de o estilo carregar, a lateral e a barra estariam visíveis.
    await expect(navigation(page)).toHaveCount(1)
    const link = navigation(page).getByRole("link", { name })
    const more = navigation(page).getByRole("button", { name: "Mais" })
    if ((await more.isVisible()) && !(await link.isVisible()))
        await more.click()
    return link
}

/** Preenche a tela do provedor, que já deve estar aberta. */
export async function submitLogin(page: Page, username: string) {
    await page.locator("#username").fill(username)
    await page.locator("#password").fill(password)
    await page.locator("#kc-login").click()
}

/** Entra pela página pedida e confirma que voltou a ela. */
export async function signIn(page: Page, username = "ana", path = SITE) {
    await page.goto(path)
    await submitLogin(page, username)
    await expect(page).toHaveURL(path)
}
