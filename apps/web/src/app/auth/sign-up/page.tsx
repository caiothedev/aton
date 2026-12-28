import type { Metadata } from "next"
import Link from "next/link"
import { SignUpForm } from "@/_components/ui/forms/account-forms.tsx"
import { AuthPage } from "@/_components/ui/layout/auth-page.tsx"
import {
    entrance,
    withReturn,
    type EntranceSearch,
} from "@/_server/entrance.ts"

export const metadata: Metadata = { title: "Criar conta" }

export default async function SignUpPage(props: {
    searchParams: EntranceSearch
}) {
    const returnTo = await entrance("/auth/sign-up", props.searchParams)
    return (
        <AuthPage
            title="Criar conta"
            footer={
                <>
                    Já tem conta?{" "}
                    <Link href={withReturn("/auth/login", returnTo)}>
                        Entrar
                    </Link>
                </>
            }
        >
            <SignUpForm returnTo={returnTo} />
        </AuthPage>
    )
}
