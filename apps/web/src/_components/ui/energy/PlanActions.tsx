"use client"

import type { PlanSummary, Site } from "@aton/api/schemas"
import { FormDialog } from "@/_components/ui/forms/Form.tsx"
import page from "@/_components/ui/layout/Page.module.css"
import { send } from "@/_lib/shared/send.ts"

/** Aprova ou cancela um plano que ainda aceita uma decisão. */
export function PlanActions(props: {
    site: Pick<Site, "organization_id" | "id">
    plan: Pick<PlanSummary, "id" | "status">
}) {
    const { site, plan } = props
    const url = `/organizations/${site.organization_id}/sites/${site.id}/energy-plans/${plan.id}`
    return (
        <div className={page.actions}>
            {plan.status === "proposed" && (
                <FormDialog
                    open="Aprovar plano"
                    openVariant="primary"
                    title="Aprovar plano"
                    submit="Aprovar plano"
                    action={() => send("PUT", `${url}/approval`)}
                >
                    <p>
                        A aprovação fica registrada em seu nome e vale até o fim
                        do plano. Nenhum comando é enviado à bateria.
                    </p>
                </FormDialog>
            )}
            <FormDialog
                open="Cancelar plano"
                title="Cancelar plano"
                submit="Cancelar plano"
                dismiss="Manter plano"
                destructive
                action={() => send("PUT", `${url}/cancellation`)}
            >
                <p>
                    Um plano cancelado não pode ser retomado. Outro é proposto
                    em até uma hora.
                </p>
            </FormDialog>
        </div>
    )
}
