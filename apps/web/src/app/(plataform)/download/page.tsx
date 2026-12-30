import { Globe, Monitor, Smartphone, type LucideIcon } from "lucide-react"
import Link from "next/link"
import { PublicPage } from "@/_components/layout/PublicPage"
import { buttonClass } from "@/_components/ui/common/Button.tsx"
import { pageMetadata } from "@/_lib/shared/site.ts"

export const metadata = pageMetadata({
    path: "/download",
    title: "Download",
    description:
        "Onde usar o Aton hoje, como abri-lo em uma janela própria e a situação dos aplicativos para computador e celular.",
})

interface Platform {
    name: string
    systems: string
    text: string
    status: string
    icon: LucideIcon
}

const PLATFORMS: Platform[] = [
    {
        name: "Navegador",
        systems: "Qualquer sistema",
        text: "Todas as páginas do painel, sem instalar nada.",
        status: "Disponível",
        icon: Globe,
    },
    {
        name: "Computador",
        systems: "Windows, macOS e Linux",
        text: "O painel completo em um aplicativo próprio.",
        status: "Em desenvolvimento",
        icon: Monitor,
    },
    {
        name: "Celular",
        systems: "Android e iOS",
        text: "Visão geral da instalação, bateria e alertas.",
        status: "Em desenvolvimento",
        icon: Smartphone,
    },
]

const SHORTCUTS = [
    {
        name: "Chrome, no computador",
        text: "Abra o menu do navegador, escolha “Transmitir, salvar e compartilhar” e depois “Instalar página como app”.",
    },
    {
        name: "Edge, no computador",
        text: "Abra o menu do navegador, escolha “Aplicativos” e depois “Instalar este site como um aplicativo”.",
    },
    {
        name: "Safari, no Mac",
        text: "No menu “Arquivo”, escolha “Adicionar ao Dock”.",
    },
    {
        name: "Android e iPhone",
        text: "No menu do navegador ou em “Compartilhar”, escolha a opção de adicionar à tela inicial.",
    },
]

export default function DownloadPage() {
    return (
        <PublicPage
            title="Use o Aton no navegador"
            lead="O painel completo funciona no computador e no celular, sem instalação. Os aplicativos ainda estão em desenvolvimento e não têm data de lançamento."
            actions={
                <>
                    <Link href="/auth/login" className={buttonClass("primary")}>
                        Abrir o painel
                    </Link>
                    <Link
                        href="/auth/sign-up"
                        className={buttonClass("secondary")}
                    >
                        Criar conta
                    </Link>
                </>
            }
        >
            <section aria-labelledby="platforms" className="grid gap-3">
                <h2 id="platforms">Onde ele funciona</h2>
                <ul className="border-t border-border">
                    {PLATFORMS.map(
                        ({ name, systems, text, status, icon: Icon }) => (
                            <li
                                key={name}
                                className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-border py-4"
                            >
                                <Icon
                                    size={20}
                                    strokeWidth={1.5}
                                    className="flex-none"
                                    aria-hidden
                                />
                                <div className="min-w-0 flex-1">
                                    <h3>{name}</h3>
                                    <p>{systems}</p>
                                    <p className="text-text-secondary">
                                        {text}
                                    </p>
                                </div>
                            </li>
                        ),
                    )}
                </ul>
            </section>
            <section aria-labelledby="shortcut" className="grid gap-4">
                <div className="grid gap-1">
                    <h2 id="shortcut">Abra em uma janela própria</h2>
                    <p className="max-w-[70ch] text-text-secondary">
                        O navegador pode criar um atalho que abre o Aton como um
                        aplicativo. Ele precisa de conexão, e os nomes das
                        opções mudam conforme a versão.
                    </p>
                </div>
                <dl className="grid gap-x-16 gap-y-6 md:grid-cols-2">
                    {SHORTCUTS.map(({ name, text }) => (
                        <div
                            key={name}
                            className="grid content-start gap-1 border-t border-border pt-3"
                        >
                            <dt className="text-label">{name}</dt>
                            <dd className="max-w-[60ch] text-text-secondary">
                                {text}
                            </dd>
                        </div>
                    ))}
                </dl>
            </section>
        </PublicPage>
    )
}
