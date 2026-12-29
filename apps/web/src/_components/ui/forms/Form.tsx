"use client"

import { OctagonAlert } from "lucide-react"
import { useRouter } from "next/navigation"
import {
    useEffect,
    useEffectEvent,
    useId,
    useRef,
    useState,
    type ComponentProps,
    type ReactNode,
} from "react"
import { SendError } from "@/_lib/shared/send.ts"
import { Button, type Variant } from "@/_components/ui/common/Button.tsx"
import styles from "./Form.module.css"

/** Janela modal nativa: prende o foco, fecha com Esc e devolve o foco a quem abriu. */
export function Dialog(props: {
    open: boolean
    title: string
    onClose: () => void
    /** Depois que a janela some por completo. */
    onClosed?: () => void
    /** Só fecha pelos botões, para não perder o que está nela. */
    keep?: boolean
    children: ReactNode
}) {
    const { open, title, onClose, onClosed, keep } = props
    const dialog = useRef<HTMLDialogElement>(null)
    const label = useId()
    // O conteúdo fica até a janela sumir, e cada abertura começa do zero.
    const [filled, setFilled] = useState(open)
    const [wasOpen, setWasOpen] = useState(open)
    const [opening, setOpening] = useState(0)
    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setFilled(true)
            // Reabrir antes de a janela sumir também descarta o que foi digitado.
            setOpening(opening + 1)
        }
    }
    useEffect(() => {
        if (!open) return
        const element = dialog.current
        const opener = document.activeElement
        element?.showModal()
        return () => {
            element?.close()
            if (opener instanceof HTMLElement) opener.focus()
        }
    }, [open])
    const finish = useEffectEvent(() => {
        setFilled(false)
        onClosed?.()
    })
    useEffect(() => {
        if (open || !filled) return
        let reopened = false
        const transitions = dialog.current?.getAnimations() ?? []
        void Promise.allSettled(
            transitions.map(({ finished }) => finished),
        ).then(() => {
            if (!reopened) finish()
        })
        return () => {
            reopened = true
        }
    }, [open, filled])
    return (
        <dialog
            ref={dialog}
            className={`${styles.dialog} fade`}
            inert={!open}
            // Sumindo, já não é uma janela para leitores de tela.
            aria-hidden={!open || undefined}
            aria-labelledby={label}
            // O navegador fecha sozinho se a pessoa insistir no Esc.
            onClose={({ currentTarget }) => {
                if (!currentTarget.open) onClose()
            }}
            onCancel={(event) => {
                // Quem mostra a janela é o estado do React.
                event.preventDefault()
                if (!keep) onClose()
            }}
        >
            {filled && (
                <div key={opening} className={styles.body}>
                    <h2 id={label}>{title}</h2>
                    {props.children}
                </div>
            )}
        </dialog>
    )
}

export const Failure = ({ children }: { children: ReactNode }) => (
    <p role="alert" className={styles.failure}>
        <OctagonAlert size={16} strokeWidth={1.5} aria-hidden />
        <span>{children}</span>
    </p>
)

/** Botão que abre uma janela com um formulário e atualiza a página ao concluir. */
export function FormDialog(props: {
    /** Texto do botão que abre. */
    open: string
    /** Distingue botões iguais para leitores de tela. */
    about?: string
    openVariant?: Variant
    title: string
    /** Diz o que acontece: "Cadastrar equipamento". */
    submit: string
    destructive?: boolean
    /** Texto do botão que fecha sem enviar. */
    dismiss?: string
    action: (data: FormData) => Promise<void>
    /** No lugar de atualizar a página. */
    onDone?: () => void
    children?: ReactNode
}) {
    const router = useRouter()
    const [open, setOpen] = useState(false)
    const [sending, setSending] = useState(false)
    const [failure, setFailure] = useState("")
    const close = () => setOpen(false)
    const submit = async (data: FormData) => {
        setSending(true)
        setFailure("")
        try {
            await props.action(data)
            close()
            if (props.onDone) props.onDone()
            else router.refresh()
        } catch (error) {
            if (!(error instanceof SendError)) throw error
            setFailure(error.message)
        } finally {
            setSending(false)
        }
    }
    return (
        <>
            <Button
                variant={props.openVariant ?? "secondary"}
                onClick={() => {
                    setFailure("")
                    setOpen(true)
                }}
            >
                {props.open}
                {props.about && (
                    <span className="visually-hidden">: {props.about}</span>
                )}
            </Button>
            <Dialog open={open} title={props.title} onClose={close}>
                <form
                    className={styles.form}
                    onSubmit={(event) => {
                        event.preventDefault()
                        void submit(new FormData(event.currentTarget))
                    }}
                >
                    {props.children}
                    {failure && <Failure>{failure}</Failure>}
                    <div className={styles.actions}>
                        <Button onClick={close}>
                            {props.dismiss ?? "Cancelar"}
                        </Button>
                        <Button
                            type="submit"
                            variant={
                                props.destructive ? "destructive" : "primary"
                            }
                            busy={sending}
                        >
                            {props.submit}
                        </Button>
                    </div>
                </form>
            </Dialog>
        </>
    )
}

export function Field(
    props: ComponentProps<"input"> & {
        label: string
        hint?: string
        /** Dentro do campo, à direita. */
        unit?: string
    },
) {
    const { label, hint, unit, ...input } = props
    const description = useId()
    return (
        <label className={styles.field}>
            <span>
                {label}
                {unit && <span className="visually-hidden"> em {unit}</span>}
            </span>
            <span className={styles.control}>
                <input
                    {...input}
                    aria-describedby={hint ? description : undefined}
                />
                {unit && (
                    <span className={styles.unit} aria-hidden>
                        {unit}
                    </span>
                )}
            </span>
            {hint && (
                <span id={description} className={styles.hint}>
                    {hint}
                </span>
            )}
        </label>
    )
}

export function Select(
    props: ComponentProps<"select"> & {
        label: string
        options: readonly (readonly [value: string, text: string])[]
    },
) {
    const { label, options, ...select } = props
    return (
        <label className={styles.field}>
            <span>{label}</span>
            <span className={styles.control}>
                <select {...select}>
                    {options.map(([value, text]) => (
                        <option key={value} value={value}>
                            {text}
                        </option>
                    ))}
                </select>
            </span>
        </label>
    )
}

/** Identificador usado nos tópicos MQTT; não muda depois. */
export const IdentifierField = ({ hint }: { hint: string }) => (
    <Field
        label="Identificador"
        name="id"
        required
        pattern="[a-z0-9][a-z0-9_\-]{0,63}"
        title="Letras minúsculas sem acento, números, _ e -, começando por letra ou número"
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        hint={hint}
    />
)

export const NameField = ({ value }: { value?: string }) => (
    <Field
        label="Nome"
        name="name"
        required
        maxLength={120}
        pattern=".*\S.*"
        title="Informe um nome"
        autoComplete="off"
        defaultValue={value}
    />
)

export const textOf = (data: FormData, name: string) =>
    String(data.get(name) ?? "").trim()

/** undefined quando o campo ficou vazio: vazio não é zero. */
export function numberOf(data: FormData, name: string): number | undefined {
    const text = textOf(data, name)
    return text === "" ? undefined : Number(text)
}
