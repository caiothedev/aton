import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Button } from "@/_components/ui/common/Button.tsx"
import { CopyId } from "@/_components/ui/common/Copy.tsx"
import { Landing } from "@/_components/ui/landing/Landing.tsx"
import { Notice } from "@/_components/ui/layout/Notice.tsx"
import { api } from "@/_server/api.ts"
import { sessionId, sessions } from "@/_server/session.ts"

export const metadata: Metadata = {
    title: { absolute: "Aton | Plataforma distribuída de energia" },
}

export default async function HomePage() {
    // Quem já entrou vai direto ao painel.
    if (!(await sessions.accessToken(await sessionId()))) return <Landing />

    const [first] = await api.organizations()
    if (first) redirect(`/organizations/${first.id}`)
    const me = await api.me()

    return (
        <Notice
            standalone
            title="Você ainda não participa de uma organização"
            action={
                <form action="/auth/logout" method="post">
                    <Button type="submit">Sair</Button>
                </form>
            }
        >
            <p>
                Envie o seu ID a um proprietário ou administrador e peça para
                ser incluído:
            </p>
            <CopyId value={me.id} label="Copiar ID" />
        </Notice>
    )
}
