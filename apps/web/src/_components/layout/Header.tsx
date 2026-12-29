import Link from "next/link"
import { buttonClass } from "@/_components/ui/common/Button.tsx"

export default function Header() {
    return (
        <header className="w-full h-(--header-height) flex flex-row items-center justify-center border-b border-border bg-bg p-3 md:sticky md:top-0 md:z-1">
            <div className="w-full max-w-300 flex flex-row items-center justify-between gap-3">
                <div className="flex flex-row items-center gap-3">
                    <span className="font-semibold text-ink">Aton</span>
                    <nav className="flex flex-row gap-3 items-center">
                        <button className="">Plataforma</button>
                        <Link href="">Sobre</Link>
                    </nav>
                </div>
                <div className="flex flex-row gap-2">
                    <Link
                        href="/auth/sign-up"
                        className={buttonClass("primary")}
                    >
                        Criar conta
                    </Link>
                    <Link
                        href="/auth/login"
                        className={buttonClass("secondary")}
                    >
                        Entrar
                    </Link>
                </div>
            </div>
        </header>
    )
}
