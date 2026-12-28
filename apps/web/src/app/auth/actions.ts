"use server"

import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { config } from "@/_server/config.ts"
import { IdentityError, signIn, signUp } from "@/_server/identity.ts"
import { safeReturnTo } from "@/_server/requests.ts"
import { SESSION_COOKIE, sessionCookie, sessions } from "@/_server/session.ts"
import type { Tokens } from "@/_server/sessions.ts"

export interface FormState {
    failure?: string
    /** Volta para os campos; a senha, não. */
    name?: string
    email?: string
}

const textOf = (data: FormData, name: string) => {
    const value = data.get(name)
    return typeof value === "string" ? value : ""
}

async function enter(
    data: FormData,
    typed: FormState,
    authenticate: () => Promise<Tokens>,
): Promise<FormState> {
    const { webUrl } = config()
    if ((await headers()).get("origin") !== webUrl.origin)
        return { ...typed, failure: "Abra esta página pelo endereço do Aton." }
    try {
        const tokens = await authenticate()
        const jar = await cookies()
        // Quem já tinha uma sessão neste navegador fica só com a nova.
        sessions.end(jar.get(SESSION_COOKIE)?.value)
        jar.set(SESSION_COOKIE, sessions.create(tokens), sessionCookie())
    } catch (error) {
        if (error instanceof IdentityError)
            return { ...typed, failure: error.message }
        console.error("sign in failed", error)
        return {
            ...typed,
            failure: "O serviço não respondeu. Tente novamente.",
        }
    }
    redirect(safeReturnTo(textOf(data, "return_to"), webUrl))
}

export async function login(_: FormState, data: FormData): Promise<FormState> {
    const email = textOf(data, "email").trim()
    return enter(data, { email }, () => signIn(email, textOf(data, "password")))
}

export async function createAccount(
    _: FormState,
    data: FormData,
): Promise<FormState> {
    const name = textOf(data, "name").trim()
    const email = textOf(data, "email").trim()
    return enter(data, { name, email }, () =>
        signUp(name, email, textOf(data, "password")),
    )
}
