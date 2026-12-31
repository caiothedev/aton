"use server"

import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { config } from "@/_server/config.ts"
import {
    IdentityError,
    requestPasswordReset,
    resetPassword,
    sendVerification,
    signIn,
    signOut,
    signUp,
    verifyEmail,
} from "@/_server/identity.ts"
import { safeReturnTo } from "@/_server/requests.ts"
import { SESSION_COOKIE, sessionCookie, sessions } from "@/_server/session.ts"
import type { Tokens } from "@/_server/sessions.ts"

export interface FormState {
    failure?: string
    /** O pedido foi aceito, e não há mais o que preencher. */
    done?: boolean
    /** Volta para os campos; a senha, não. */
    name?: string
    email?: string
}

const textOf = (data: FormData, name: string) => {
    const value = data.get(name)
    return typeof value === "string" ? value : ""
}

/** Executa o que o formulário pede e explica a falha, sem perder o que foi digitado. */
async function attempt(
    typed: FormState,
    work: () => Promise<void>,
): Promise<FormState> {
    if ((await headers()).get("origin") !== config().webUrl.origin)
        return { ...typed, failure: "Abra esta página pelo endereço do Aton." }
    try {
        await work()
        return { ...typed, done: true }
    } catch (error) {
        if (error instanceof IdentityError)
            return { ...typed, failure: error.message }
        console.error("account request failed", error)
        return {
            ...typed,
            failure: "O serviço não respondeu. Tente novamente.",
        }
    }
}

async function enter(
    data: FormData,
    typed: FormState,
    authenticate: () => Promise<Tokens>,
): Promise<FormState> {
    const state = await attempt(typed, async () => {
        const tokens = await authenticate()
        const jar = await cookies()
        // Quem já tinha uma sessão neste navegador fica só com a nova.
        const previous = sessions.end(jar.get(SESSION_COOKIE)?.value)
        if (previous) signOut(previous).catch(() => {})
        jar.set(SESSION_COOKIE, sessions.create(tokens), sessionCookie())
    })
    if (state.failure) return state
    redirect(safeReturnTo(textOf(data, "return_to"), config().webUrl))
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

export async function askNewPassword(
    _: FormState,
    data: FormData,
): Promise<FormState> {
    const email = textOf(data, "email").trim()
    return attempt({ email }, async () => {
        await requestPasswordReset(email)
    })
}

export async function setNewPassword(
    _: FormState,
    data: FormData,
): Promise<FormState> {
    return attempt({}, async () => {
        await resetPassword(textOf(data, "token"), textOf(data, "password"))
        // A troca encerrou todas as sessões da conta, inclusive a deste navegador.
        const jar = await cookies()
        sessions.end(jar.get(SESSION_COOKIE)?.value)
        jar.delete(SESSION_COOKIE)
    })
}

/** O access token diz se o e-mail foi confirmado; o anterior diria que não. */
const reread = async () =>
    sessions.refresh((await cookies()).get(SESSION_COOKIE)?.value)

export async function confirmEmail(
    _: FormState,
    data: FormData,
): Promise<FormState> {
    return attempt({}, async () => {
        await verifyEmail(textOf(data, "token"))
        await reread()
    })
}

export async function resendVerification(): Promise<FormState> {
    let confirmed = false
    const state = await attempt({}, async () => {
        const session = sessions.peek(
            (await cookies()).get(SESSION_COOKIE)?.value,
        )
        // Sem sessão, a página de destino leva ao login.
        if (!session) return void (confirmed = true)
        try {
            await sendVerification(session)
        } catch (error) {
            if (
                !(error instanceof IdentityError) ||
                error.code !== "email_verified"
            )
                throw error
            // Confirmado em outro navegador.
            await reread()
            confirmed = true
        }
    })
    if (confirmed) redirect("/")
    return state
}

/** Para quem confirmou em outro navegador. */
export async function checkConfirmation(): Promise<void> {
    await reread()
    redirect("/")
}
