import type { Metadata } from "next"
import Link from "next/link"
import { AuthPage } from "@/_components/layout/AuthPage"
import { ConfirmEmailForm } from "@/_components/ui/forms/AccountForms.tsx"
import { linkToken, type LinkSearch } from "@/_server/entrance.ts"

export const metadata: Metadata = { title: "Confirmar e-mail" }

/** Só confirma no envio: filtros de e-mail abrem os links antes da pessoa. */
export default async function ConfirmEmailPage(props: {
    searchParams: LinkSearch
}) {
    const token = await linkToken(props.searchParams)
    return (
        <AuthPage
            title="Confirmar e-mail"
            footer={
                <>
                    O link venceu? <Link href="/">Abra o Aton</Link> e peça
                    outro.
                </>
            }
        >
            <ConfirmEmailForm token={token} />
        </AuthPage>
    )
}
