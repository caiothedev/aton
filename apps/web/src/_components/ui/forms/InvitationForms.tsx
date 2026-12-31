"use client"

import type { Invitation, Organization } from "@aton/api/schemas"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { grantable } from "@/_lib/organization/roles.ts"
import { send, SendError } from "@/_lib/shared/send.ts"
import { Button } from "@/_components/ui/common/Button.tsx"
import { Failure, Field, FormDialog, Select, textOf } from "./Form.tsx"
import { RoleHelp, roleOptions } from "./OrganizationForms.tsx"

const invitationsUrl = (organization: Organization) =>
    `/organizations/${organization.id}/invitations`

export const InviteMember = (props: { organization: Organization }) => {
    const { organization } = props
    return (
        <FormDialog
            open="Convidar"
            title="Convidar por e-mail"
            submit="Enviar convite"
            action={async (data) => {
                await send("POST", invitationsUrl(organization), {
                    email: textOf(data, "email"),
                    role: textOf(data, "role"),
                })
            }}
        >
            <Field
                label="E-mail"
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                hint="A pessoa precisa entrar com este e-mail para aceitar. O convite vale por 7 dias."
            />
            <Select
                label="Papel"
                name="role"
                defaultValue="viewer"
                options={roleOptions(organization.role)}
            />
            <RoleHelp />
        </FormDialog>
    )
}

export function InvitationActions(props: {
    organization: Organization
    invitation: Invitation
}) {
    const { organization, invitation } = props
    // Só um proprietário lida com o convite de outro.
    if (!grantable(organization.role).includes(invitation.role)) return null
    return (
        <div className="flex flex-wrap gap-2">
            <FormDialog
                open="Reenviar"
                about={invitation.email}
                openVariant="quiet"
                title="Reenviar convite"
                submit="Reenviar convite"
                action={async () => {
                    await send("POST", invitationsUrl(organization), {
                        email: invitation.email,
                        role: invitation.role,
                    })
                }}
            >
                <p>
                    {invitation.email} recebe um link novo, e o anterior deixa
                    de funcionar.
                </p>
            </FormDialog>
            <FormDialog
                open="Cancelar"
                about={`convite de ${invitation.email}`}
                openVariant="quiet"
                title="Cancelar convite"
                submit="Cancelar convite"
                dismiss="Voltar"
                destructive
                action={async () => {
                    await send(
                        "DELETE",
                        `${invitationsUrl(organization)}/${invitation.id}`,
                    )
                }}
            >
                <p>O link enviado a {invitation.email} deixa de funcionar.</p>
            </FormDialog>
        </div>
    )
}

export function AcceptInvitation(props: {
    token: string
    organization: string
}) {
    const router = useRouter()
    const [sending, setSending] = useState(false)
    const [failure, setFailure] = useState("")
    const accept = async () => {
        setSending(true)
        setFailure("")
        try {
            await send("POST", "/invitations/accept", { token: props.token })
            router.replace(`/organizations/${props.organization}`)
        } catch (error) {
            if (!(error instanceof SendError)) throw error
            setFailure(error.message)
            setSending(false)
        }
    }
    return (
        <div className="grid justify-items-start gap-4">
            {failure && <Failure>{failure}</Failure>}
            <Button
                variant="primary"
                busy={sending}
                onClick={() => void accept()}
            >
                Aceitar convite
            </Button>
        </div>
    )
}
