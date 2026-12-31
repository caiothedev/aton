import type { Metadata } from "next"
import Link from "next/link"
import { AuthPage } from "@/_components/layout/AuthPage"
import { NewPasswordForm } from "@/_components/ui/forms/AccountForms.tsx"
import { linkToken, type LinkSearch } from "@/_server/entrance.ts"

export const metadata: Metadata = { title: "Criar nova senha" }

export default async function NewPasswordPage(props: {
    searchParams: LinkSearch
}) {
    const token = await linkToken(props.searchParams)
    return (
        <AuthPage
            title="Criar nova senha"
            footer={
                <>
                    O link venceu? <Link href="/auth/forgot">Pedir outro</Link>
                </>
            }
        >
            <NewPasswordForm token={token} />
        </AuthPage>
    )
}
