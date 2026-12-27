import type { Metadata } from "next"
import Link from "next/link"
import { CopyId } from "../../../../components/copy.tsx"
import {
    AddMember,
    MemberActions,
    NewSite,
    RenameOrganization,
} from "../../../../components/organization-forms.tsx"
import { PageHeader, Table } from "../../../../components/page.tsx"
import styles from "../../../../components/page.module.css"
import { canManage, ROLES } from "../../../../lib/roles.ts"
import { api } from "../../../../server/api.ts"

export const metadata: Metadata = { title: "Organização" }

export default async function SettingsPage(props: {
    params: Promise<{ organization_id: string }>
}) {
    const { organization_id } = await props.params
    const [me, organization, members, sites] = await Promise.all([
        api.me(),
        api.organization(organization_id),
        api.members(organization_id),
        api.sites(organization_id),
    ])
    const manager = canManage(organization.role)
    const base = `/organizations/${organization_id}`
    return (
        <>
            <PageHeader
                title="Organização"
                action={
                    manager && (
                        <RenameOrganization organization={organization} />
                    )
                }
            >
                <span>{organization.name}</span>
                <span>Seu papel: {ROLES[organization.role]}</span>
            </PageHeader>
            {!manager && (
                <p className={styles.section}>
                    Proprietários e administradores alteram a organização, as
                    instalações e os membros.
                </p>
            )}
            <section className={styles.section}>
                <div className={styles.top}>
                    <h2>Instalações</h2>
                    {manager && <NewSite organization={organization} />}
                </div>
                {sites.length === 0 ? (
                    <p>Nenhuma instalação cadastrada.</p>
                ) : (
                    <Table
                        label="Instalações"
                        rows={sites}
                        rowKey={(site) => site.id}
                        columns={[
                            {
                                title: "Nome",
                                cell: (site) => (
                                    <Link
                                        href={`${base}/sites/${site.id}/settings`}
                                        className={styles.name}
                                    >
                                        {site.name}
                                    </Link>
                                ),
                            },
                            { title: "Identificador", cell: (site) => site.id },
                            { title: "Fuso", cell: (site) => site.timezone },
                        ]}
                    />
                )}
            </section>
            <section className={styles.section}>
                <div className={styles.top}>
                    <h2>Membros</h2>
                    {manager && <AddMember organization={organization} />}
                </div>
                <Table
                    label="Membros"
                    rows={members}
                    rowKey={(member) => member.user_id}
                    columns={[
                        {
                            title: "Nome",
                            cell: (member) => (
                                <span className={styles.name}>
                                    {member.name ?? "Sem nome"}
                                    {member.user_id === me.id && " (você)"}
                                </span>
                            ),
                        },
                        {
                            title: "E-mail",
                            cell: (member) => member.email ?? "Sem e-mail",
                        },
                        {
                            title: "Papel",
                            cell: (member) => ROLES[member.role],
                        },
                        {
                            title: "Ações",
                            cell: (member) => (
                                <MemberActions
                                    organization={organization}
                                    member={member}
                                    self={member.user_id === me.id}
                                />
                            ),
                        },
                    ]}
                />
            </section>
            <section className={styles.section}>
                <h2>Seu ID</h2>
                <p>
                    Quem administra outra organização precisa dele para incluir
                    você.
                </p>
                <CopyId value={me.id} label="Copiar ID" />
            </section>
            {manager && (
                <section className={styles.section}>
                    <h2>Alterações</h2>
                    <p>
                        <Link href={`${base}/settings/audit`}>
                            Ver quem alterou o quê
                        </Link>
                    </p>
                </section>
            )}
        </>
    )
}
