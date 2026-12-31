import type { Metadata } from "next"
import Link from "next/link"
import { Notice } from "@/_components/layout/Notice"
import { Button } from "@/_components/ui/common/Button.tsx"
import { AcceptInvitation } from "@/_components/ui/forms/InvitationForms.tsx"
import { ROLES } from "@/_lib/organization/roles.ts"
import { api } from "@/_server/api.ts"
import { linkToken, type LinkSearch } from "@/_server/entrance.ts"

export const metadata: Metadata = {
    title: "Convite",
    robots: { index: false },
}

export default async function InvitationPage(props: {
    searchParams: LinkSearch
}) {
    const token = await linkToken(props.searchParams)
    const invitation = await api.invitation(token)
    if (!invitation)
        return (
            <Notice
                standalone
                title="Este convite não vale mais"
                action={<Link href="/">Abrir o painel</Link>}
            >
                <p>
                    Ele foi aceito, cancelado ou venceu. Se você ainda não
                    participa da organização, peça outro a quem convidou.
                </p>
            </Notice>
        )

    const me = await api.me()
    if (me.email?.toLowerCase() !== invitation.email)
        return (
            <Notice
                standalone
                title="Este convite é de outra conta"
                action={
                    <form action="/auth/logout" method="post">
                        <Button type="submit">Sair</Button>
                    </form>
                }
            >
                <p>
                    O convite foi enviado a {invitation.email}, e você entrou
                    como {me.email}. Saia e abra o link de novo com a conta
                    certa.
                </p>
            </Notice>
        )

    return (
        <Notice
            standalone
            title={`Convite para ${invitation.organization_name}`}
            action={
                <AcceptInvitation
                    token={token}
                    organization={invitation.organization_id}
                />
            }
        >
            <p>
                Você vai participar como {ROLES[invitation.role].toLowerCase()}.
            </p>
        </Notice>
    )
}
