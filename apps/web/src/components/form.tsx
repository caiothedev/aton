"use client"

import { OctagonAlert } from "lucide-react"
import { useRouter } from "next/navigation"
import {
    useEffect,
    useId,
    useRef,
    useState,
    type ComponentProps,
    type ReactNode,
} from "react"
import { SendError } from "../lib/send.ts"
import button from "./button.module.css"
import styles from "./form.module.css"

type Variant = "primary" | "secondary" | "quiet" | "destructive"

export const Button = ({
    variant = "secondary",
    ...props
}: ComponentProps<"button"> & { variant?: Variant }) => (
    <button
        type="button"
        {...props}
        className={`${button.button} ${button[variant]}`}
    />
)

/** Janela modal nativa: prende o foco, fecha com Esc e devolve o foco a quem abriu. */
export function Dialog(props: {
    title: string
    onClose: () => void
    /** Só fecha pelos botões, para não perder o que está nela. */
    keep?: boolean
    children: ReactNode
}) {
    const { title, onClose, keep } = props
    const dialog = useRef<HTMLDialogElement>(null)
    const label = useId()
    useEffect(() => {
        const element = dialog.current
        const opener = document.activeElement
        element?.showModal()
        return () => {
            element?.close()
            // A janela sai da página ao fechar, e o navegador perderia o foco.
            if (opener instanceof HTMLElement) opener.focus()
        }
    }, [])
    return (
        <dialog
            ref={dialog}
            className={styles.dialog}
            aria-labelledby={label}
            // O navegador fecha sozinho se a pessoa insistir no Esc.
            onClose={onClose}
            onCancel={(event) => {
                // Quem mostra a janela é o estado do React.
                event.preventDefault()
                if (!keep) onClose()
            }}
        >
            <div className={styles.body}>
                <h2 id={label}>{title}</h2>
                {props.children}
            </div>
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
    action: (data: FormData) => Promise<void>
    /** No lugar de atualizar a página. */
    onDone?: () => void
    children?: ReactNode
}) {
    const router = useRouter()
    const [open, setOpen] = useState(false)
    const [sending, setSending] = useState(false)
    const [failure, setFailure] = useState("")
    const close = () => {
        setOpen(false)
        setFailure("")
    }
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
                onClick={() => setOpen(true)}
            >
                {props.open}
                {props.about && (
                    <span className="visually-hidden">: {props.about}</span>
                )}
            </Button>
            {open && (
                <Dialog title={props.title} onClose={close}>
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
                            <Button onClick={close}>Cancelar</Button>
                            <Button
                                type="submit"
                                variant={
                                    props.destructive
                                        ? "destructive"
                                        : "primary"
                                }
                                disabled={sending}
                            >
                                {props.submit}
                            </Button>
                        </div>
                    </form>
                </Dialog>
            )}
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
