"use client"

import { useActionState, type ReactNode } from "react"
import { createAccount, login, type FormState } from "@/app/auth/actions.ts"
import { Button } from "@/_components/ui/common/button.tsx"
import { Failure, Field } from "./form.tsx"

type Action = (state: FormState, data: FormData) => Promise<FormState>

function AccountForm(props: {
    action: Action
    returnTo: string
    submit: string
    children: (state: FormState) => ReactNode
}) {
    const [state, action, sending] = useActionState(props.action, {})
    return (
        <form action={action} className="grid gap-4">
            <input type="hidden" name="return_to" value={props.returnTo} />
            {props.children(state)}
            {state.failure && <Failure>{state.failure}</Failure>}
            <Button type="submit" variant="primary" disabled={sending}>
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

export const LoginForm = ({ returnTo }: { returnTo: string }) => (
    <AccountForm action={login} returnTo={returnTo} submit="Entrar">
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
        returnTo={returnTo}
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
                <Field
                    label="Senha"
                    name="password"
                    type="password"
                    required
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                    hint="Pelo menos 12 caracteres"
                />
            </>
        )}
    </AccountForm>
)
