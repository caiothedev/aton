import type { Metadata } from "next"
import Link from "next/link"
import { CopyId } from "@/_components/ui/common/Copy.tsx"
import {
    AddMember,
    MemberActions,
    NewOrganization,
    NewSite,
    RenameOrganization,
} from "@/_components/ui/forms/OrganizationForms.tsx"
import {
    InvitationActions,
    InviteMember,
} from "@/_components/ui/forms/InvitationForms.tsx"
import { PageHeader, Table } from "@/_components/layout/Page"
import styles from "@/_components/layout/Page.module.css"
import { canManage, ROLES } from "@/_lib/organization/roles.ts"
import { api } from "@/_server/api.ts"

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
    const invitations = manager ? await api.invitations(organization_id) : []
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
                    {manager && (
                        <div className="flex flex-wrap gap-2">
                            <InviteMember organization={organization} />
                            <AddMember organization={organization} />
                        </div>
                    )}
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
            {invitations.length > 0 && (
                <section className={styles.section}>
                    <h2>Convites enviados</h2>
                    <Table
                        label="Convites enviados"
                        rows={invitations}
                        rowKey={(invitation) => invitation.id}
                        columns={[
                            {
                                title: "E-mail",
                                cell: (invitation) => (
                                    <span className={styles.name}>
                                        {invitation.email}
                                    </span>
                                ),
                            },
                            {
                                title: "Papel",
                                cell: (invitation) => ROLES[invitation.role],
                            },
                            {
                                title: "Situação",
                                cell: (invitation) =>
                                    invitation.expired
                                        ? "Vencido"
                                        : "Aguardando resposta",
                            },
                            {
                                title: "Ações",
                                cell: (invitation) => (
                                    <InvitationActions
                                        organization={organization}
                                        invitation={invitation}
                                    />
                                ),
                            },
                        ]}
                    />
                </section>
            )}
            <section className={styles.section}>
                <h2>Seu ID</h2>
                <p>
                    Quem administra outra organização pode incluir você por ele,
                    sem enviar um convite.
                </p>
                <CopyId value={me.id} label="Copiar ID" />
            </section>
            <section className={styles.section}>
                <div className={styles.top}>
                    <h2>Outra organização</h2>
                    <NewOrganization />
                </div>
                <p>
                    Cada organização tem as próprias instalações e membros. Você
                    será o proprietário da nova.
                </p>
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
