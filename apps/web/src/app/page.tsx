import { redirect } from "next/navigation"
import { Button } from "@/_components/ui/common/Button.tsx"
import { CopyId } from "@/_components/ui/common/Copy.tsx"
import { Notice } from "@/_components/ui/layout/Notice.tsx"
import { api } from "@/_server/api.ts"

export default async function HomePage() {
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
