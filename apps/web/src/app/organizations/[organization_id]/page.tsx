import Link from "next/link"
import { redirect } from "next/navigation"
import { Notice } from "@/_components/layout/Notice"
import { NewSite } from "@/_components/ui/forms/OrganizationForms.tsx"
import { canManage } from "@/_lib/organization/roles.ts"
import { api } from "@/_server/api.ts"

export default async function OrganizationPage(props: {
    params: Promise<{ organization_id: string }>
}) {
    const { organization_id } = await props.params
    const [first] = await api.sites(organization_id)
    if (first) redirect(`/organizations/${organization_id}/sites/${first.id}`)

    const organization = await api.organization(organization_id)
    if (canManage(organization.role))
        return (
            <Notice
                title="Nenhuma instalação cadastrada"
                action={<NewSite organization={organization} />}
            >
                <p>
                    Cadastre a primeira instalação de {organization.name}.
                    Depois, inclua os equipamentos dela.
                </p>
            </Notice>
        )

    return (
        <Notice
            title="Nenhuma instalação cadastrada"
            action={
                <Link href={`/organizations/${organization_id}/settings`}>
                    Abrir a página da organização
                </Link>
            }
        >
            <p>Peça a um proprietário ou administrador para cadastrar uma.</p>
        </Notice>
    )
}
