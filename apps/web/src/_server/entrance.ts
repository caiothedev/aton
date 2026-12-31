import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { config } from "./config.ts"
import { safeReturnTo } from "./requests.ts"
import { sessionId, sessions } from "./session.ts"

export type EntranceSearch = Promise<{ return_to?: string | string[] }>

export type LinkSearch = Promise<{ token?: string | string[] }>

/** Token de um link enviado por e-mail. Vazio se faltar; a API o recusa. */
export async function linkToken(search: LinkSearch): Promise<string> {
    const { token } = await search
    return typeof token === "string" ? token : ""
}

/** Prepara uma página de entrada e devolve para onde ir depois dela. */
export async function entrance(path: string, search: EntranceSearch) {
    // Antes da configuração: marca a página como dinâmica, e o build não a executa.
    const { return_to } = await search
    const { webUrl } = config()
    const returnTo = safeReturnTo(
        typeof return_to === "string" ? return_to : null,
        webUrl,
    )
    // O cookie precisa nascer no endereço público; 127.0.0.1, por exemplo, é outro.
    if ((await headers()).get("host") !== webUrl.host)
        redirect(new URL(withReturn(path, returnTo), webUrl).href)
    // Com a API fora do ar, a página ainda abre.
    const token = await sessions
        .accessToken(await sessionId())
        .catch(() => undefined)
    if (token) redirect(returnTo)
    return returnTo
}

export const withReturn = (path: string, returnTo: string) =>
    returnTo === "/"
        ? path
        : `${path}?return_to=${encodeURIComponent(returnTo)}`
