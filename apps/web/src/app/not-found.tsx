import Link from "next/link"
import button from "../components/button.module.css"
import { Notice } from "../components/notice.tsx"

export default function NotFoundPage() {
    return (
        <Notice
            standalone
            title="Página não encontrada"
            action={
                <Link
                    href="/"
                    className={`${button.button} ${button.secondary}`}
                >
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
