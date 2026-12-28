import Link from "next/link"
import { buttonClass } from "@/_components/ui/common/Button.tsx"
import { Notice } from "@/_components/ui/layout/Notice.tsx"

export default function NotFoundPage() {
    return (
        <Notice
            standalone
            title="Página não encontrada"
            action={
                <Link href="/" className={buttonClass("secondary")}>
                    Ir para o início
                </Link>
            }
        >
            <p>
                O endereço não existe ou você não tem acesso a ele. Um
                proprietário ou administrador da organização pode incluir você.
            </p>
        </Notice>
    )
}
