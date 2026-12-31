import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Button } from "@/_components/ui/common/Button.tsx"
import { CopyId } from "@/_components/ui/common/Copy.tsx"
import { Landing } from "@/_components/pages/Landing"
import { Notice } from "@/_components/layout/Notice"
import { PendingConfirmation } from "@/_components/ui/forms/AccountForms.tsx"
import { NewOrganization } from "@/_components/ui/forms/OrganizationForms.tsx"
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

    const signOut = (
        <form action="/auth/logout" method="post">
            <Button type="submit">Sair</Button>
        </form>
    )
    if (!me.email_verified)
        return (
            <Notice
                standalone
                title="Confirme o seu e-mail"
                action={<PendingConfirmation>{signOut}</PendingConfirmation>}
            >
                <p>
                    Enviamos um link para {me.email}. Confirme o endereço para
                    criar a sua organização. Se não achar a mensagem, confira o
                    spam.
                </p>
            </Notice>
        )

    return (
        <Notice
            standalone
            title="Você ainda não participa de uma organização"
            action={
                <div className="flex flex-wrap gap-2">
                    <NewOrganization variant="primary" />
                    {signOut}
                </div>
            }
        >
            <div className="grid gap-4">
                <p>
                    Crie uma organização para cadastrar as suas instalações e
                    equipamentos. Você será o proprietário dela.
                </p>
                <div>
                    <p>
                        Para participar de uma que já existe, peça um convite
                        para {me.email} ou envie o seu ID a um proprietário ou
                        administrador dela:
                    </p>
                    <CopyId value={me.id} label="Copiar ID" />
                </div>
            </div>
        </Notice>
    )
}
