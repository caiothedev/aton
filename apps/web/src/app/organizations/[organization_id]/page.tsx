import Link from "next/link"
import { redirect } from "next/navigation"
import { Notice } from "../../../components/notice.tsx"
import { api } from "../../../server/api.ts"

export default async function OrganizationPage(props: {
    params: Promise<{ organization_id: string }>
}) {
    const { organization_id } = await props.params
    const [first] = await api.sites(organization_id)
    if (first) redirect(`/organizations/${organization_id}/sites/${first.id}`)
    return (
        <Notice
            title="Nenhuma instalação cadastrada"
            action={
                <Link href={`/organizations/${organization_id}/settings`}>
                    Abrir a página da organização
                </Link>
            }
        >
            <p>
                Proprietários e administradores cadastram instalações. No
                ambiente local, <code>npm run simulate</code> cria uma com
                equipamentos simulados.
            </p>
        </Notice>
    )
}
