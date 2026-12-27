import type { ReactNode } from "react"
import { Shell } from "../../../components/shell.tsx"
import { api } from "../../../server/api.ts"

export default async function OrganizationLayout(props: {
    children: ReactNode
    params: Promise<{ organization_id: string }>
}) {
    const { organization_id } = await props.params
    const [me, organization, organizations, sites] = await Promise.all([
        api.me(),
        api.organization(organization_id),
        api.organizations(),
        api.sites(organization_id),
    ])
    return (
        <Shell
            // A última instalação aberta é de uma organização só.
            key={organization_id}
            me={me}
            organization={organization}
            organizations={organizations}
            sites={sites}
        >
            {props.children}
        </Shell>
    )
}
