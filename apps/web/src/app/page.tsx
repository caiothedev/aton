import { redirect } from "next/navigation"
import button from "../components/button.module.css"
import { CopyId } from "../components/copy.tsx"
import { Notice } from "../components/notice.tsx"
import { api } from "../server/api.ts"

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
                    <button className={`${button.button} ${button.secondary}`}>
                        Sair
                    </button>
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
