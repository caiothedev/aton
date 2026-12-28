import {
    Battery,
    Plug,
    Sun,
    Thermometer,
    TriangleAlert,
    Unplug,
    UtilityPole,
    type LucideIcon,
} from "lucide-react"
import Link from "next/link"
import Footer from "@/_components/Footer.tsx"
import { buttonClass } from "@/_components/ui/common/Button.tsx"
import { FlowExample } from "./FlowExample.tsx"

interface Item {
    name: string
    text: string
    icon: LucideIcon
    /** Só para fontes de energia. */
    color?: string
}

const SOURCES: Item[] = [
    {
        name: "Geração solar",
        text: "Potência ao longo do dia, energia gerada e pico do período.",
        icon: Sun,
        color: "var(--color-solar)",
    },
    {
        name: "Bateria",
        text: "Estado de carga (SOC), potência e temperatura, junto dos limites configurados.",
        icon: Battery,
        color: "var(--color-battery)",
    },
    {
        name: "Rede elétrica",
        text: "Energia importada e exportada, tensão e frequência.",
        icon: UtilityPole,
        color: "var(--color-grid)",
    },
    {
        name: "Consumo",
        text: "Potência ao longo do dia, energia consumida e pico do período.",
        icon: Plug,
        color: "var(--color-load)",
    },
]

const ALERTS: Item[] = [
    {
        name: "Equipamento sem comunicação",
        text: "As leituras pararam de chegar no prazo configurado.",
        icon: Unplug,
    },
    {
        name: "Leituras descartadas",
        text: "O equipamento enviou dados fora do formato ou da faixa aceita.",
        icon: TriangleAlert,
    },
    {
        name: "Carga da bateria fora dos limites",
        text: "O SOC passou do mínimo ou do máximo definido para ela.",
        icon: Battery,
    },
    {
        name: "Temperatura fora dos limites",
        text: "O equipamento passou da temperatura definida para ele.",
        icon: Thermometer,
    },
]

const STEPS = [
    {
        name: "O equipamento envia",
        text: "Cada um se conecta com a própria credencial, que pode ser trocada ou revogada pelo painel.",
    },
    {
        name: "O Aton confere",
        text: "Leituras inválidas são separadas, e as repetidas não contam duas vezes.",
    },
    {
        name: "Você acompanha",
        text: "O painel se atualiza em tempo real, e o histórico pode ser visto por semana, mês ou ano.",
    },
]

/** Página de entrada para quem ainda não entrou na conta. */
export function Landing() {
    return (
        <>
            <main className="mx-auto grid w-full max-w-300 gap-16 px-4 py-12 md:px-6 lg:px-8 lg:py-16">
                <div className="grid gap-12 lg:grid-cols-2 lg:items-center lg:gap-16">
                    <div className="grid justify-items-start gap-6">
                        <h1 className="max-w-[14ch] text-display text-balance">
                            Veja de onde vem a sua energia agora
                        </h1>
                        <p className="max-w-[48ch] text-[16px]/6 text-text-secondary">
                            O Aton reúne geração solar, bateria, rede elétrica e
                            consumo de cada instalação em um só painel, e avisa
                            quando algo sai do normal.
                        </p>
                        <div className="flex flex-wrap gap-2">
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
                        <p className="max-w-[48ch] text-text-secondary">
                            Para ver uma instalação, um administrador da
                            organização precisa incluir você.
                        </p>
                    </div>
                    <FlowExample />
                </div>

                <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
                    <List title="O que você acompanha" items={SOURCES} />
                    <List title="O que vira alerta" items={ALERTS} />
                </div>

                <section aria-labelledby="steps" className="grid gap-4">
                    <h2 id="steps">Do equipamento ao painel</h2>
                    <ol className="m-0 grid list-none gap-6 p-0 md:grid-cols-3">
                        {STEPS.map(({ name, text }, index) => (
                            <li
                                key={name}
                                className="grid content-start gap-1 border-t border-ink pt-3"
                            >
                                <h3>
                                    {index + 1}. {name}
                                </h3>
                                <p className="max-w-[48ch] text-text-secondary">
                                    {text}
                                </p>
                            </li>
                        ))}
                    </ol>
                </section>
            </main>
            <Footer />
        </>
    )
}

function List({ title, items }: { title: string; items: Item[] }) {
    return (
        <section className="grid content-start gap-3">
            <h2>{title}</h2>
            <ul className="border-t border-border">
                {items.map(({ name, text, icon: Icon, color }) => (
                    <li
                        key={name}
                        className="flex gap-3 border-b border-border py-3"
                    >
                        <Icon
                            size={20}
                            strokeWidth={1.5}
                            color={color}
                            className="flex-none"
                            aria-hidden
                        />
                        <div>
                            <h3>{name}</h3>
                            <p className="text-text-secondary">{text}</p>
                        </div>
                    </li>
                ))}
            </ul>
        </section>
    )
}
