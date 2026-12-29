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
import type { CSSProperties } from "react"
import Footer from "@/_components/layout/Footer"
import { buttonClass } from "@/_components/ui/common/Button.tsx"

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

const MARQUEE = [
    "Baterias",
    "Painéis solares",
    "Inversores",
    "Rede elétrica",
    "Medidores",
    "Consumo",
    "Sensores",
    "Alertas",
]

/** Página de entrada para quem ainda não entrou na conta. */
export function Landing() {
    return (
        <>
            {/* O conteúdo fica na coluna do meio; a faixa ocupa também as laterais. */}
            <main className="grid w-full grid-cols-[minmax(16px,1fr)_minmax(0,1136px)_minmax(16px,1fr)] gap-y-16 overflow-x-clip py-12 md:grid-cols-[minmax(24px,1fr)_minmax(0,1136px)_minmax(24px,1fr)] md:gap-y-20 lg:grid-cols-[minmax(32px,1fr)_minmax(0,1136px)_minmax(32px,1fr)] lg:py-16">
                <div className="col-start-2 min-h-[60dvh] flex flex-col items-center justify-center gap-6 text-center pt-5 lg:pt-10">
                    <h1 className="max-w-[18ch] text-main-title">
                        Veja de onde vem toda a sua energia agora
                    </h1>
                    <p className="max-w-[52ch] text-[16px]/6 text-text-secondary">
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
                </div>
                <Marquee items={MARQUEE} />
                <div className="col-start-2 grid gap-12 lg:grid-cols-2 lg:gap-16 py-6">
                    <List title="O que você acompanha" items={SOURCES} />
                    <List title="O que vira alerta" items={ALERTS} />
                </div>
                <section
                    aria-labelledby="steps"
                    className="col-start-2 grid gap-4 py-6"
                >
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
                <section
                    aria-labelledby="cta"
                    className="col-start-2 flex flex-col items-start gap-6 rounded-panel bg-surface-strong p-6 md:flex-row md:items-center md:justify-between md:gap-12 lg:p-12"
                >
                    <div className="grid gap-3">
                        <h2
                            id="cta"
                            className="max-w-[24ch] text-metric text-balance"
                        >
                            Acompanhe a energia da sua instalação
                        </h2>
                        <p className="max-w-[52ch] text-[16px]/6 text-text-secondary">
                            Crie a sua conta e envie o seu ID a quem administra
                            a organização. Assim que incluírem você, o painel já
                            abre com os dados dela.
                        </p>
                    </div>
                    <div className="flex flex-row items-center gap-2">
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
                        <span className="font-semibold">ou</span>
                        <div>
                            <Link
                                href="/about"
                                className={buttonClass("primary")}
                            >
                                Explorar funcionalidades
                            </Link>
                        </div>
                    </div>
                </section>
            </main>
            <Footer />
        </>
    )
}

/** Quantas vezes a lista se repete na faixa. */
const MARQUEE_COPIES = 8

/**
 * Faixa em movimento contínuo, de uma borda à outra da janela, que para com o mouse
 * em cima. A cada ciclo ela anda uma cópia; as outras precisam cobrir a janela
 * sozinhas, e a largura mínima garante isso mesmo com o zoom muito reduzido.
 */
function Marquee({ items }: { items: string[] }) {
    return (
        // A margem negativa esconde as pontas, que a inclinação afastaria da borda; o degradê
        // termina onde a janela começa e tem largura fixa, para ficar só nos cantos.
        <div className="group col-span-full -mx-4 rotate-1 overflow-hidden border-y border-border py-6 mask-x-from-[calc(100%-56px)] mask-x-to-[calc(100%-16px)] md:mask-x-from-[calc(100%-112px)]">
            <div
                className="flex w-max animate-marquee group-hover:[animation-play-state:paused]"
                style={
                    {
                        "--marquee-copies": MARQUEE_COPIES,
                        minWidth: `${(100 * MARQUEE_COPIES) / (MARQUEE_COPIES - 1)}%`,
                    } as CSSProperties
                }
            >
                {Array.from({ length: MARQUEE_COPIES }, (_, copy) => (
                    <ul
                        key={copy}
                        aria-hidden={copy > 0}
                        className="flex flex-1 justify-around"
                    >
                        {items.map((item) => (
                            <li
                                key={item}
                                className="mx-4 flex-none text-[18px]/7 font-semibold whitespace-nowrap uppercase"
                            >
                                {item}
                            </li>
                        ))}
                    </ul>
                ))}
            </div>
        </div>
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
