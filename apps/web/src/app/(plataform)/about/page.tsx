import {
    Battery,
    Bell,
    Building2,
    CalendarClock,
    ChartColumn,
    Cpu,
    HeartPulse,
    LayoutDashboard,
    Plug,
    Sun,
    UtilityPole,
} from "lucide-react"
import Link from "next/link"
import { PublicPage } from "@/_components/layout/PublicPage"
import { buttonClass } from "@/_components/ui/common/Button.tsx"
import { IconList, type IconItem } from "@/_components/ui/common/IconList.tsx"
import { Steps } from "@/_components/ui/common/Steps.tsx"
import { CONTACT_URL, pageMetadata } from "@/_lib/shared/site.ts"

export const metadata = pageMetadata({
    path: "/about",
    title: "Sobre",
    description:
        "O que o Aton faz, como uma leitura chega do equipamento ao painel e em que estágio o projeto está.",
})

const FEATURES: { title: string; items: IconItem[] }[] = [
    {
        title: "Operação",
        items: [
            {
                name: "Visão geral",
                text: "De onde vem a energia agora e o que está errado, em tempo real.",
                icon: LayoutDashboard,
            },
            {
                name: "Alertas",
                text: "O que aconteceu, em qual equipamento, e quem já reconheceu.",
                icon: Bell,
            },
            {
                name: "Planos de energia",
                text: "Uma recomendação simulada de uso da bateria para as próximas 24 horas, com o motivo e o custo estimado.",
                icon: CalendarClock,
            },
        ],
    },
    {
        title: "Energia",
        items: [
            {
                name: "Geração solar",
                text: "Potência, energia gerada e pico do período.",
                icon: Sun,
                color: "var(--color-solar)",
            },
            {
                name: "Bateria",
                text: "Estado de carga (SOC), potência e temperatura.",
                icon: Battery,
                color: "var(--color-battery)",
            },
            {
                name: "Rede elétrica",
                text: "Importação, exportação, tensão e frequência.",
                icon: UtilityPole,
                color: "var(--color-grid)",
            },
            {
                name: "Consumo",
                text: "Potência, energia consumida e pico do período.",
                icon: Plug,
                color: "var(--color-load)",
            },
            {
                name: "Histórico",
                text: "As quatro fontes lado a lado, por dia, semana, mês ou ano.",
                icon: ChartColumn,
            },
        ],
    },
    {
        title: "Sistema",
        items: [
            {
                name: "Equipamentos",
                text: "Cadastro, limites de operação e a credencial de cada um.",
                icon: Cpu,
            },
            {
                name: "Saúde do sistema",
                text: "Quais serviços da plataforma respondem.",
                icon: HeartPulse,
            },
            {
                name: "Organização",
                text: "Instalações, tarifas, membros com quatro papéis e o registro de quem alterou o quê.",
                icon: Building2,
            },
        ],
    },
]

const PATH = [
    {
        name: "Ingestão",
        text: "O equipamento envia por MQTT, com a própria credencial. Cada leitura é conferida contra um contrato, e as inválidas são separadas.",
    },
    {
        name: "Processamento",
        text: "Uma leitura só é confirmada na origem depois de gravada no destino. Se chegar repetida, não conta duas vezes.",
    },
    {
        name: "Painel",
        text: "As leituras ficam em um banco de séries temporais, e cada mudança chega à tela aberta sem recarregar a página.",
    },
]

const PRINCIPLES = [
    {
        name: "Dado ausente não é zero",
        text: "Atual, atrasado e indisponível têm aparências diferentes. Um inversor sem comunicação nunca aparece como um inversor que não gera.",
    },
    {
        name: "O normal é silencioso",
        text: "O que funciona bem não chama atenção. A cor identifica uma fonte de energia ou sinaliza um problema.",
    },
    {
        name: "Cada organização vê só o que é dela",
        text: "A separação é verificada na API e de novo no banco de dados.",
    },
    {
        name: "Toda recomendação se explica",
        text: "Um plano de energia mostra os motivos, as previsões e a comparação com o autoconsumo. A decisão é sempre de uma pessoa.",
    },
]

export default function AboutPage() {
    return (
        <PublicPage
            title="Toda a energia da instalação em um só lugar"
            lead="O Aton é uma plataforma distribuída de energia. Ele recebe as leituras de painéis solares, baterias, consumo e rede elétrica, confere cada uma e mostra o que está acontecendo agora."
            actions={
                <>
                    <Link
                        href="/auth/sign-up"
                        className={buttonClass("primary")}
                    >
                        Criar conta
                    </Link>
                    <Link href="/help" className={buttonClass("secondary")}>
                        Ver como começar
                    </Link>
                </>
            }
        >
            <div className="grid gap-12 md:grid-cols-2 lg:grid-cols-3 lg:gap-8">
                {FEATURES.map(({ title, items }) => (
                    <IconList key={title} title={title} items={items} />
                ))}
            </div>
            <Steps id="path" title="O caminho de uma leitura" items={PATH} />
            <section aria-labelledby="principles" className="grid gap-4">
                <h2 id="principles">O que guia o projeto</h2>
                <dl className="grid gap-x-16 gap-y-6 md:grid-cols-2">
                    {PRINCIPLES.map(({ name, text }) => (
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
            <section
                aria-labelledby="stage"
                className="grid gap-3 rounded-panel bg-surface-strong p-6 lg:p-12"
            >
                <h2 id="stage" className="text-metric">
                    Em que estágio está
                </h2>
                <p className="max-w-[70ch] text-[16px]/6 text-text-secondary">
                    O Aton ainda não tem uma versão estável. Os dados de
                    demonstração vêm de um simulador, e a plataforma não deve
                    ser usada para controlar equipamentos reais.
                </p>
                <p className="max-w-[70ch] text-[16px]/6 text-text-secondary">
                    O projeto é feito por{" "}
                    <a href={CONTACT_URL} className="text-ink">
                        caiothedev
                    </a>
                    .
                </p>
            </section>
        </PublicPage>
    )
}
