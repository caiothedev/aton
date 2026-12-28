"use client"

import type { Asset, Site } from "@aton/api/schemas"
import { useRouter } from "next/navigation"
import { useRef, useState } from "react"
import {
    FIELD_INFO,
    FIELDS,
    readConfiguration,
} from "@/_lib/assets/configuration.ts"
import { send, SendError } from "@/_lib/shared/send.ts"
import { ASSET_TYPES } from "@/_lib/assets/state.ts"
import { CopyId } from "@/_components/ui/common/copy.tsx"
import { Button } from "@/_components/ui/common/button.tsx"
import {
    Dialog,
    Field,
    FormDialog,
    IdentifierField,
    NameField,
    numberOf,
    Select,
    textOf,
} from "./form.tsx"
import styles from "./form.module.css"
import page from "@/_components/ui/layout/page.module.css"

type AssetType = Asset["type"]

const TYPES = Object.entries(ASSET_TYPES) as [AssetType, string][]

function AssetFields(props: { type: AssetType; asset?: Asset }) {
    const { type, asset } = props
    return (
        <>
            <Field
                label="Atrasado depois de"
                name="stale_after_seconds"
                type="number"
                unit="segundos"
                required
                min={1}
                max={604_800}
                step={1}
                defaultValue={asset?.stale_after_seconds ?? 300}
                hint="Sem leitura por mais tempo que isto, o equipamento aparece como atrasado."
            />
            {FIELDS[type].length > 0 && (
                <fieldset className={styles.fieldset}>
                    <legend className={styles.legend}>
                        Limites de operação (opcionais)
                    </legend>
                    <div className={styles.pair}>
                        {FIELDS[type].map((field) => {
                            const { label, unit, min, max } = FIELD_INFO[field]
                            return (
                                <Field
                                    // Trocar o tipo não reaproveita valores.
                                    key={`${type}/${field}`}
                                    label={label}
                                    name={field}
                                    type="number"
                                    unit={unit}
                                    min={min}
                                    max={max}
                                    step="any"
                                    defaultValue={asset?.configuration[field]}
                                />
                            )
                        })}
                    </div>
                </fieldset>
            )}
        </>
    )
}

function bodyOf(type: AssetType, data: FormData) {
    const configuration = readConfiguration(type, (field) =>
        numberOf(data, field),
    )
    if (typeof configuration === "string") throw new SendError(0, configuration)
    return {
        name: textOf(data, "name"),
        stale_after_seconds: numberOf(data, "stale_after_seconds"),
        configuration,
    }
}

const siteUrl = (site: Pick<Site, "organization_id" | "id">) =>
    `/organizations/${site.organization_id}/sites/${site.id}`
const assetUrl = (asset: Asset) =>
    `/organizations/${asset.organization_id}/sites/${asset.site_id}/assets/${asset.id}`

export function NewAsset({ site }: { site: Site }) {
    const router = useRouter()
    const [type, setType] = useState<AssetType>("BATTERY_SYSTEM")
    const created = useRef("")
    return (
        <FormDialog
            open="Cadastrar equipamento"
            openVariant="primary"
            title="Cadastrar equipamento"
            submit="Cadastrar equipamento"
            action={async (data) => {
                const id = textOf(data, "id")
                await send("POST", `${siteUrl(site)}/assets`, {
                    id,
                    type,
                    ...bodyOf(type, data),
                })
                created.current = id
            }}
            // O próximo passo é emitir a credencial, na página do equipamento.
            onDone={() =>
                router.push(`${siteUrl(site)}/assets/${created.current}`)
            }
        >
            <Select
                label="Tipo"
                name="type"
                options={TYPES}
                value={type}
                onChange={(event) =>
                    setType(event.currentTarget.value as AssetType)
                }
            />
            <NameField />
            <IdentifierField hint="Faz parte do endereço em que o equipamento publica. Não muda depois." />
            <AssetFields type={type} />
        </FormDialog>
    )
}

export const EditAsset = ({ asset }: { asset: Asset }) => (
    <FormDialog
        open="Editar equipamento"
        title={`Editar ${asset.name}`}
        submit="Salvar equipamento"
        action={async (data) => {
            await send("PATCH", assetUrl(asset), bodyOf(asset.type, data))
        }}
    >
        <NameField value={asset.name} />
        <AssetFields type={asset.type} asset={asset} />
    </FormDialog>
)

const STILL_CONNECTED =
    "O broker não confirmou a queda da conexão aberta. Repita a operação para garantir que ela termine."

interface Issued {
    username: string
    password: string
    disconnected: boolean
}

/** Emite, troca e revoga o acesso do equipamento ao broker MQTT. */
export function CredentialActions({ asset }: { asset: Asset }) {
    const router = useRouter()
    const [issued, setIssued] = useState<Issued | null>(null)
    const [showing, setShowing] = useState(false)
    const [stillConnected, setStillConnected] = useState(false)
    const active = asset.credential.status === "active"
    const url = `${assetUrl(asset)}/credential`
    return (
        <>
            <div className={page.actions}>
                <FormDialog
                    open={active ? "Trocar credencial" : "Emitir credencial"}
                    title={active ? "Trocar credencial" : "Emitir credencial"}
                    submit={active ? "Trocar credencial" : "Emitir credencial"}
                    destructive={active}
                    action={async () => {
                        const issued = await send<Issued>("PUT", url)
                        setIssued(issued)
                        setShowing(true)
                        setStillConnected(active && !issued.disconnected)
                    }}
                >
                    <p>
                        {active
                            ? "A senha atual deixa de valer e o equipamento é desconectado. Ele só volta a enviar leituras com a senha nova."
                            : "O equipamento usa a credencial para enviar leituras. A senha aparece uma única vez."}
                    </p>
                </FormDialog>
                {active && (
                    <FormDialog
                        open="Revogar credencial"
                        title="Revogar credencial"
                        submit="Revogar credencial"
                        destructive
                        action={async () => {
                            const { disconnected } = await send<{
                                disconnected: boolean
                            }>("DELETE", url)
                            setStillConnected(!disconnected)
                        }}
                    >
                        <p>
                            {asset.name} é desconectado e para de enviar
                            leituras até receber outra credencial.
                        </p>
                    </FormDialog>
                )}
            </div>
            {stillConnected && <p role="alert">{STILL_CONNECTED}</p>}
            <Dialog
                open={showing}
                title="Guarde a credencial agora"
                keep
                onClose={() => setShowing(false)}
                // A senha não fica na página depois de a janela sumir.
                onClosed={() => setIssued(null)}
            >
                <p>
                    A senha não pode ser consultada depois. Se ela se perder,
                    será preciso trocar a credencial.
                </p>
                <div className={styles.field}>
                    <span>Usuário</span>
                    <CopyId
                        value={issued?.username ?? ""}
                        label="Copiar usuário"
                    />
                </div>
                <div className={styles.field}>
                    <span>Senha</span>
                    <CopyId
                        value={issued?.password ?? ""}
                        label="Copiar senha"
                    />
                </div>
                <div className={styles.actions}>
                    <Button
                        variant="primary"
                        onClick={() => {
                            setShowing(false)
                            router.refresh()
                        }}
                    >
                        Já guardei a senha
                    </Button>
                </div>
            </Dialog>
        </>
    )
}
