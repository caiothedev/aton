import type { Metadata } from "next"
import Link from "next/link"
import { AuthPage } from "@/_components/layout/AuthPage"
import { ForgotPasswordForm } from "@/_components/ui/forms/AccountForms.tsx"

export const metadata: Metadata = { title: "Esqueci a senha" }

export default function ForgotPasswordPage() {
    return (
        <AuthPage
            title="Esqueci a senha"
            footer={
                <>
                    Lembrou? <Link href="/auth/login">Entrar</Link>
                </>
            }
        >
            <ForgotPasswordForm />
        </AuthPage>
    )
}
