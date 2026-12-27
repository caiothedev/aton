import type { Metadata } from "next"
import { buttonClass } from "@/_components/ui/common/button.tsx"
import { Notice } from "@/_components/ui/layout/notice.tsx"

export const metadata: Metadata = { title: "Falha ao entrar" }

const REASONS: Record<string, string> = {
    unavailable: "O provedor de identidade não respondeu.",
    expired:
        "A tentativa venceu ou começou em outro navegador. O dashboard precisa de cookies para entrar.",
}

export default async function LoginErrorPage(props: {
    searchParams: Promise<{ reason?: string }>
}) {
    const { reason = "" } = await props.searchParams
    return (
        <Notice
            standalone
            title="Não foi possível entrar"
            action={
                // Uma rota do servidor, não uma página: o Link tentaria pré-carregá-la.
                <a href="/auth/login" className={buttonClass("primary")}>
                    Tentar novamente
                </a>
            }
        >
            <p>
                {REASONS[reason] ??
                    "O provedor de identidade recusou a entrada."}
            </p>
        </Notice>
    )
}
