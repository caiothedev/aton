"use client"

import type { Member, Organization, Role, Site } from "@aton/api/schemas"
import { useRouter } from "next/navigation"
import { useRef } from "react"
import { canManageMember, grantable, ROLES } from "@/_lib/organization/roles.ts"
import { send } from "@/_lib/shared/send.ts"
import {
    Field,
    FormDialog,
    IdentifierField,
    NameField,
    Select,
    textOf,
} from "./Form.tsx"
import type { Variant } from "@/_components/ui/common/Button.tsx"
import page from "@/_components/layout/Page.module.css"

const organizationUrl = (id: string) => `/organizations/${id}`

/** Quem cria é o proprietário. */
export function NewOrganization({ variant }: { variant?: Variant }) {
    const router = useRouter()
    const created = useRef("")
    return (
        <FormDialog
            open="Criar organização"
            {...(variant && { openVariant: variant })}
            title="Criar organização"
            submit="Criar organização"
            action={async (data) => {
                const id = textOf(data, "id")
                await send("POST", "/organizations", {
                    id,
                    name: textOf(data, "name"),
                })
                created.current = id
            }}
            onDone={() => {
                router.push(organizationUrl(created.current))
                // A lista de organizações fica no layout, que não recarrega sozinho.
                router.refresh()
            }}
        >
            <NameField />
            <IdentifierField hint="Único em todo o Aton, como fazenda_sol. Faz parte do endereço em que os equipamentos publicam e não muda depois." />
        </FormDialog>
    )
}

export const RenameOrganization = (props: { organization: Organization }) => (
    <FormDialog
        open="Renomear organização"
        title="Renomear organização"
        submit="Salvar nome"
        action={async (data) => {
            await send("PATCH", organizationUrl(props.organization.id), {
                name: textOf(data, "name"),
            })
        }}
    >
        <NameField value={props.organization.name} />
    </FormDialog>
)

export const roleOptions = (mine: Role) =>
    grantable(mine).map((role) => [role, ROLES[role]] as const)

export const RoleHelp = () => (
    <p>
        Leitores só consultam. Operadores também reconhecem alertas e decidem
        sobre planos. Administradores cuidam de equipamentos, instalações e
        membros. Proprietários também gerenciam outros proprietários.
    </p>
)

export const AddMember = ({ organization }: { organization: Organization }) => (
    <FormDialog
        open="Incluir pelo ID"
        title="Incluir membro"
        submit="Incluir membro"
        action={async (data) => {
            const id = textOf(data, "user_id").toLowerCase()
            await send(
                "PUT",
                `${organizationUrl(organization.id)}/members/${id}`,
                { role: textOf(data, "role") },
            )
        }}
    >
        <Field
            label="ID da pessoa"
            name="user_id"
            required
            pattern="\s*[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\s*"
            title="O ID completo, como aparece para a pessoa"
            autoComplete="off"
            spellCheck={false}
            hint="A pessoa entra uma vez no Aton e copia o ID que aparece para ela."
        />
        <Select
            label="Papel"
            name="role"
            options={roleOptions(organization.role)}
        />
        <RoleHelp />
    </FormDialog>
)

export function MemberActions(props: {
    organization: Organization
    member: Member
    /** É a própria pessoa. */
    self: boolean
}) {
    const { organization, member, self } = props
    const router = useRouter()
    const name = member.name ?? member.email ?? member.user_id
    const url = `${organizationUrl(organization.id)}/members/${member.user_id}`
    const manages = canManageMember(organization.role, member.role)
    return (
        <div className={page.actions}>
            {manages && (
                <FormDialog
                    open="Trocar papel"
                    about={name}
                    openVariant="quiet"
                    title={`Trocar o papel de ${name}`}
                    submit="Trocar papel"
                    action={async (data) => {
                        await send("PUT", url, { role: textOf(data, "role") })
                    }}
                >
                    <Select
                        label="Papel"
                        name="role"
                        defaultValue={member.role}
                        options={roleOptions(organization.role)}
                    />
                    <RoleHelp />
                </FormDialog>
            )}
            {(manages || self) && (
                <FormDialog
                    open={self ? "Sair da organização" : "Remover"}
                    {...(!self && { about: name })}
                    openVariant="quiet"
                    title={self ? "Sair da organização" : `Remover ${name}`}
                    submit={self ? "Sair da organização" : "Remover membro"}
                    destructive
                    action={async () => {
                        await send("DELETE", url)
                    }}
                    // Quem sai já não pode ver esta página.
                    onDone={() => (self ? router.push("/") : router.refresh())}
                >
                    <p>
                        {self ? "Você perde" : `${name} perde`} o acesso a{" "}
                        {organization.name} na hora. Para voltar, será preciso
                        ser incluído de novo.
                    </p>
                </FormDialog>
            )}
        </div>
    )
}

/** Sugestões; qualquer fuso IANA é aceito. */
const zones = () => Intl.supportedValuesOf("timeZone")

const TimezoneField = ({ value }: { value: string }) => (
    <>
        <Field
            label="Fuso horário"
            name="timezone"
            required
            maxLength={64}
            list="timezones"
            autoComplete="off"
            spellCheck={false}
            defaultValue={value}
            hint="Define quando cada dia começa nos gráficos e nas tarifas."
        />
        <datalist id="timezones">
            {zones().map((zone) => (
                <option key={zone} value={zone} />
            ))}
        </datalist>
    </>
)

const siteBody = (data: FormData) => ({
    name: textOf(data, "name"),
    timezone: textOf(data, "timezone"),
})

export function NewSite({ organization }: { organization: Organization }) {
    const router = useRouter()
    const created = useRef("")
    return (
        <FormDialog
            open="Cadastrar instalação"
            title="Cadastrar instalação"
            submit="Cadastrar instalação"
            action={async (data) => {
                const id = textOf(data, "id")
                await send(
                    "POST",
                    `${organizationUrl(organization.id)}/sites`,
                    {
                        id,
                        ...siteBody(data),
                    },
                )
                created.current = id
            }}
            onDone={() => {
                router.push(
                    `${organizationUrl(organization.id)}/sites/${created.current}/assets`,
                )
                // O seletor de instalações fica no layout, que não recarrega sozinho.
                router.refresh()
            }}
        >
            <NameField />
            <IdentifierField hint="Faz parte do endereço em que os equipamentos publicam. Não muda depois." />
            <TimezoneField value="America/Sao_Paulo" />
        </FormDialog>
    )
}

export const EditSite = ({ site }: { site: Site }) => (
    <FormDialog
        open="Editar instalação"
        title={`Editar ${site.name}`}
        submit="Salvar instalação"
        action={async (data) => {
            await send(
                "PATCH",
                `${organizationUrl(site.organization_id)}/sites/${site.id}`,
                siteBody(data),
            )
        }}
    >
        <NameField value={site.name} />
        <TimezoneField value={site.timezone} />
    </FormDialog>
)
