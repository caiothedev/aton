import {
    Activity,
    Bell,
    CalendarClock,
    ChartColumn,
    Eye,
    KeyRound,
    ScrollText,
} from "lucide-react"
import Link from "next/link"
import { PublicPage } from "@/_components/layout/PublicPage"
import { buttonClass } from "@/_components/ui/common/Button.tsx"
import { IconList, type IconItem } from "@/_components/ui/common/IconList.tsx"
import { Steps } from "@/_components/ui/common/Steps.tsx"
import { pageMetadata } from "@/_lib/shared/site.ts"

export const metadata = pageMetadata({
    path: "/mcp",
    title: "MCP",
    description:
        "A integração do Aton com assistentes de IA pelo Model Context Protocol, em desenvolvimento: o que ela vai consultar e com quais limites.",
})

const QUESTIONS = [
    "De onde veio a energia da instalação hoje?",
    "Algum equipamento está sem comunicação agora?",
    "Quanto importamos da rede nesta semana, comparado à anterior?",
    "Por que o plano recomenda carregar a bateria de madrugada?",
]

const DATA: IconItem[] = [
    {
        name: "Estado atual",
        text: "A última leitura de cada equipamento, com o horário dela.",
        icon: Activity,
    },
    {
        name: "Histórico",
        text: "Geração, bateria, rede e consumo resumidos por hora ou por dia.",
        icon: ChartColumn,
    },
    {
        name: "Alertas",
        text: "O que abriu, o que foi reconhecido e o que já se resolveu.",
        icon: Bell,
    },
    {
        name: "Planos de energia",
        text: "A recomendação simulada, com previsões, motivos e custo estimado.",
        icon: CalendarClock,
    },
]

const LIMITS: IconItem[] = [
    {
        name: "Só leitura",
        text: "A primeira versão consulta. Aprovar planos, reconhecer alertas e trocar credenciais continuam no painel.",
        icon: Eye,
    },
    {
        name: "O mesmo acesso que você",
        text: "O assistente vê apenas as organizações de que você participa.",
        icon: KeyRound,
    },
    {
        name: "Números com contexto",
        text: "Toda resposta traz unidade, horário e se o dado está atual, atrasado ou ausente.",
        icon: ScrollText,
    },
]

const STEPS = [
    {
        name: "Você conecta",
        text: "Adiciona o endereço do Aton a um assistente compatível com MCP e entra com a sua conta.",
    },
    {
        name: "Você pergunta",
        text: "Em português, sem precisar saber em que página está a informação.",
    },
    {
        name: "O assistente consulta",
        text: "Ele busca os dados no Aton na hora e responde com o que encontrou.",
    },
]

export default function McpPage() {
    return (
        <PublicPage
            title="Pergunte ao seu assistente sobre a sua energia"
            lead="O Model Context Protocol (MCP) é um padrão aberto que liga assistentes de IA a outros sistemas. A integração com o Aton ainda não está disponível; esta página mostra o que está planejado."
            actions={
                <>
                    <Link
                        href="/auth/sign-up"
                        className={buttonClass("primary")}
                    >
                        Criar conta
                    </Link>
                    <Link href="/about" className={buttonClass("secondary")}>
                        Ver o que já funciona
                    </Link>
                </>
            }
        >
            <section aria-labelledby="questions" className="grid gap-4">
                <h2 id="questions">O que você vai poder perguntar</h2>
                <ul className="grid gap-4 md:grid-cols-2">
                    {QUESTIONS.map((question) => (
                        <li
                            key={question}
                            className="rounded-panel border border-border p-4 text-[16px]/6"
                        >
                            {question}
                        </li>
                    ))}
                </ul>
            </section>
            <Steps id="steps" title="Como vai funcionar" items={STEPS} />
            <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
                <IconList title="O que ele vai consultar" items={DATA} />
                <IconList title="Os limites" items={LIMITS} />
            </div>
        </PublicPage>
    )
}
