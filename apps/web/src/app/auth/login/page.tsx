import type { Metadata } from "next"
import Link from "next/link"
import { LoginForm } from "@/_components/ui/forms/AccountForms.tsx"
import { AuthPage } from "@/_components/layout/AuthPage"
import {
    entrance,
    withReturn,
    type EntranceSearch,
} from "@/_server/entrance.ts"

export const metadata: Metadata = { title: "Entrar" }

export default async function LoginPage(props: {
    searchParams: EntranceSearch
}) {
    const returnTo = await entrance("/auth/login", props.searchParams)
    return (
        <AuthPage
            title="Entrar"
            footer={
                <>
                    Ainda não tem conta?{" "}
                    <Link href={withReturn("/auth/sign-up", returnTo)}>
                        Criar conta
                    </Link>
                    <br />
                    <Link href="/auth/forgot">Esqueci a senha</Link>
                </>
            }
        >
            <LoginForm returnTo={returnTo} />
        </AuthPage>
    )
}
