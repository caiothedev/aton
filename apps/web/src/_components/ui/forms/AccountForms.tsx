"use client"

import Link from "next/link"
import { useActionState, type ReactNode } from "react"
import {
    askNewPassword,
    checkConfirmation,
    confirmEmail,
    createAccount,
    login,
    resendVerification,
    setNewPassword,
    type FormState,
} from "@/app/auth/actions.ts"
import { Button } from "@/_components/ui/common/Button.tsx"
import { Failure, Field } from "./Form.tsx"

type Action = (state: FormState, data: FormData) => Promise<FormState>

function AccountForm(props: {
    action: Action
    /** Campos que a pessoa não vê. */
    hidden?: Record<string, string>
    submit: string
    /** No lugar do formulário, depois de aceito. */
    done?: (state: FormState) => ReactNode
    children?: (state: FormState) => ReactNode
}) {
    const [state, action, sending] = useActionState(props.action, {})
    if (state.done && props.done)
        return (
            <div role="status" className="grid gap-4">
                {props.done(state)}
            </div>
        )
    return (
        <form action={action} className="grid gap-4">
            {Object.entries(props.hidden ?? {}).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
            ))}
            {props.children?.(state)}
            {state.failure && <Failure>{state.failure}</Failure>}
            <Button type="submit" variant="primary" busy={sending}>
                {props.submit}
            </Button>
        </form>
    )
}

const EmailField = ({ value }: { value: string | undefined }) => (
    <Field
        label="E-mail"
        name="email"
        type="email"
        required
        maxLength={254}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={value}
    />
)

const NewPasswordField = ({ label }: { label: string }) => (
    <Field
        label={label}
        name="password"
        type="password"
        required
        minLength={12}
        maxLength={128}
        autoComplete="new-password"
        hint="Pelo menos 12 caracteres"
    />
)

export const LoginForm = ({ returnTo }: { returnTo: string }) => (
    <AccountForm
        action={login}
        hidden={{ return_to: returnTo }}
        submit="Entrar"
    >
        {({ email }) => (
            <>
                <EmailField value={email} />
                <Field
                    label="Senha"
                    name="password"
                    type="password"
                    required
                    maxLength={128}
                    autoComplete="current-password"
                />
            </>
        )}
    </AccountForm>
)

export const SignUpForm = ({ returnTo }: { returnTo: string }) => (
    <AccountForm
        action={createAccount}
        hidden={{ return_to: returnTo }}
        submit="Criar conta"
    >
        {({ name, email }) => (
            <>
                <Field
                    label="Nome"
                    name="name"
                    required
                    maxLength={120}
                    pattern=".*\S.*"
                    title="Informe o seu nome"
                    autoComplete="name"
                    defaultValue={name}
                />
                <EmailField value={email} />
                <NewPasswordField label="Senha" />
            </>
        )}
    </AccountForm>
)

export const ForgotPasswordForm = () => (
    <AccountForm
        action={askNewPassword}
        submit="Enviar link"
        done={({ email }) => (
            <p>
                Se houver uma conta com {email}, o link para criar uma nova
                senha chega em alguns minutos. Confira também o spam.
            </p>
        )}
    >
        {({ email }) => (
            <>
                <p>
                    Informe o e-mail da sua conta. Enviaremos um link para criar
                    uma nova senha.
                </p>
                <EmailField value={email} />
            </>
        )}
    </AccountForm>
)

export const NewPasswordForm = ({ token }: { token: string }) => (
    <AccountForm
        action={setNewPassword}
        hidden={{ token }}
        submit="Salvar nova senha"
        done={() => (
            <>
                <p>
                    Senha trocada. As sessões abertas em outros aparelhos foram
                    encerradas.
                </p>
                <p>
                    <Link href="/auth/login">Entrar com a nova senha</Link>
                </p>
            </>
        )}
    >
        {() => <NewPasswordField label="Nova senha" />}
    </AccountForm>
)

export const ConfirmEmailForm = ({ token }: { token: string }) => (
    <AccountForm
        action={confirmEmail}
        hidden={{ token }}
        submit="Confirmar e-mail"
        done={() => (
            <>
                <p>E-mail confirmado.</p>
                <p>
                    <Link href="/">Abrir o painel</Link>
                </p>
            </>
        )}
    >
        {() => <p>Confirme que este e-mail é seu para usar o Aton.</p>}
    </AccountForm>
)

/** Para quem entrou e ainda não confirmou o e-mail. */
export function PendingConfirmation({ children }: { children: ReactNode }) {
    const [state, action, sending] = useActionState(resendVerification, {})
    return (
        <div className="grid gap-4">
            {state.failure && <Failure>{state.failure}</Failure>}
            <div role="status" className="empty:hidden">
                {state.done && <p>E-mail reenviado.</p>}
            </div>
            <div className="flex flex-wrap gap-2">
                <form action={checkConfirmation}>
                    <Button type="submit" variant="primary">
                        Já confirmei
                    </Button>
                </form>
                <form action={action}>
                    <Button type="submit" busy={sending}>
                        Reenviar e-mail
                    </Button>
                </form>
                {children}
            </div>
        </div>
    )
}
