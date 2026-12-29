import Link from "next/link"

const link = "bg-[linear-gradient(currentColor,currentColor)] bg-[length:0%_1px] bg-bottom-left bg-no-repeat text-ink no-underline transition-[background-size] duration-(--duration-base) ease-out hover:bg-[length:100%_1px] focus-visible:bg-[length:100%_1px]"

export default function Footer() {
    return (
        <footer className="mt-auto border-t border-border">
            <div className="mx-auto flex w-full max-w-300 flex-wrap justify-between gap-x-8 gap-y-4 px-4 py-6 text-text-secondary md:px-6 lg:px-8">
                <div>
                    <span className="font-semibold text-ink">Aton</span>
                </div>
                <div className="flex flex-col gap-3">
                    <div className="col-[5/-1] columns-4 gap-0 max-xl:col-[4/-1] max-xl:columns-3 max-lg:col-[1/-1] max-lg:columns-2 max-xs:columns-1">
                        <div className="flex flex-col gap-1.5 break-inside-avoid pb-7">
                            <span>Plataforma</span>
                            <div className="flex flex-col items-start gap-1">
                                <Link href="/about" className={link}>Sobre</Link>
                                <Link href="/mcp" className={link}>MCP</Link>
                            </div>
                        </div>
                        <div className="flex flex-col gap-1.5 break-inside-avoid pb-7">
                            <span>Auth</span>
                            <div className="flex flex-col items-start gap-1">
                                <Link href="/auth/sign-up" className={link}>Registro</Link>
                                <Link href="/auth/login" className={link}>Login</Link>
                            </div>
                        </div>
                        <div className="flex flex-col gap-1.5 break-inside-avoid pb-7">
                            <span>Legal</span>
                            <div className="flex flex-col items-start gap-1">
                                <Link href="/terms" className={link}>Termos de Uso</Link>
                                <Link href="/privacy" className={link}>Política de Privacidade</Link>
                                <Link href="/help" className={link}>Central de Ajuda</Link>
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-row items-center justify-between gap-2">
                        <span>Feito por caiothedev</span>
                    </div>
                </div>
            </div>
        </footer>
    )
}
