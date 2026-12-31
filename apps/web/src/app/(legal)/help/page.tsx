import { ChevronDown } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { PublicPage } from "@/_components/layout/PublicPage"
import { Sections } from "@/_components/layout/Sections"
import { CONTACT_URL, pageMetadata } from "@/_lib/shared/site.ts"

export const metadata = pageMetadata({
    path: "/help",
    title: "Central de Ajuda",
    description:
        "Como entrar em uma organização, conectar equipamentos, entender alertas e planos de energia e resolver problemas comuns no Aton.",
})

type Question = [question: string, answer: ReactNode]

const TOPICS: { id: string; title: string; questions: Question[] }[] = [
    {
        id: "start",
        title: "Primeiros passos",
        questions: [
            [
                "Criei a conta e não vejo nenhum dado. O que falta?",
                <p key="a">
                    Falta uma organização. Entre no Aton, confirme o seu e-mail
                    e use “Criar organização”. Para participar de uma que já
                    existe, peça um convite a um proprietário ou administrador
                    dela. Os dados aparecem quando os equipamentos de uma
                    instalação começam a publicar.
                </p>,
            ],
            [
                "Quem pode fazer o quê em uma organização?",
                <ul key="a">
                    <li>
                        <strong>Leitor:</strong> consulta tudo, sem alterar.
                    </li>
                    <li>
                        <strong>Operador:</strong> também reconhece alertas e
                        aprova ou cancela planos de energia.
                    </li>
                    <li>
                        <strong>Administrador:</strong> também cuida de
                        equipamentos, instalações, tarifas e membros.
                    </li>
                    <li>
                        <strong>Proprietário:</strong> também gerencia outros
                        proprietários.
                    </li>
                </ul>,
            ],
            [
                "Como incluo outra pessoa?",
                <p key="a">
                    Em Organização, use “Convidar” com o e-mail e o papel dela.
                    Ela recebe um link, que vale por 7 dias, e o aceita com uma
                    conta desse mesmo e-mail. É preciso ser proprietário ou
                    administrador.
                </p>,
            ],
            [
                "Posso criar uma organização pelo painel?",
                <p key="a">
                    Sim. Depois de confirmar o e-mail, o botão “Criar
                    organização” aparece ao entrar. Para criar outra, ele fica
                    na página Organização. Quem cria se torna o proprietário, e
                    o identificador escolhido não muda depois.
                </p>,
            ],
        ],
    },
    {
        id: "account",
        title: "Conta e acesso",
        questions: [
            [
                "Esqueci a minha senha. Como recupero?",
                <p key="a">
                    Na tela de entrada, use “Esqueci a senha”. O link para criar
                    outra chega por e-mail e vale por 1 hora. A troca encerra as
                    sessões abertas em todos os aparelhos.
                </p>,
            ],
            [
                "Não recebi o e-mail. O que faço?",
                <p key="a">
                    Confira o spam e se o endereço está certo. Depois, peça
                    outro na mesma tela. São até 5 a cada 15 minutos.
                </p>,
            ],
            [
                "Por que o Aton pediu para eu entrar de novo?",
                <p key="a">
                    A sessão termina depois de 1 hora sem uso ou de 12 horas ao
                    todo. Ela também termina quando a senha é trocada.
                </p>,
            ],
            [
                "Aparece “Muitas tentativas”. O que faço?",
                <p key="a">
                    Depois de 10 senhas erradas, a entrada fica bloqueada por
                    até 15 minutos no lugar de onde vieram. Espere ou crie uma
                    nova senha.
                </p>,
            ],
            [
                "Como saio de uma organização?",
                <p key="a">
                    Em Organização, encontre o seu nome entre os membros e use
                    “Sair da organização”. O último proprietário não pode sair
                    antes de passar esse papel a outra pessoa.
                </p>,
            ],
        ],
    },
    {
        id: "assets",
        title: "Equipamentos e leituras",
        questions: [
            [
                "Como conecto um equipamento?",
                <p key="a">
                    Em Equipamentos, use “Cadastrar equipamento”. Na página
                    dele, use “Emitir credencial” e configure o equipamento com
                    o usuário e a senha exibidos. O envio é por MQTT. É preciso
                    ser proprietário ou administrador.
                </p>,
            ],
            [
                "Perdi a senha de um equipamento. E agora?",
                <p key="a">
                    Ela aparece uma única vez e não pode ser consultada depois.
                    Na página do equipamento, use “Trocar credencial”: a senha
                    antiga deixa de valer, e ele só volta a enviar leituras com
                    a nova.
                </p>,
            ],
            [
                "Por que um equipamento aparece como atrasado?",
                <p key="a">
                    A última leitura é mais antiga que o prazo em “Atrasado
                    depois de”, no cadastro dele. Confira a energia e a conexão
                    do equipamento. Se ele envia em intervalos maiores, aumente
                    o prazo.
                </p>,
            ],
            [
                "Por que há uma falha na linha do gráfico?",
                <p key="a">
                    Não chegaram leituras naquele intervalo. O Aton interrompe a
                    linha em vez de mostrar zero ou ligar os pontos.
                </p>,
            ],
            [
                "Posso excluir um equipamento ou uma instalação?",
                <p key="a">
                    Não. Para impedir que um equipamento envie leituras, use
                    “Revogar credencial” na página dele. O histórico continua
                    disponível.
                </p>,
            ],
        ],
    },
    {
        id: "alerts",
        title: "Alertas",
        questions: [
            [
                "O que gera um alerta?",
                <ul key="a">
                    <li>Um equipamento que parou de enviar leituras.</li>
                    <li>
                        Leituras descartadas, por estarem fora do formato ou da
                        faixa aceita.
                    </li>
                    <li>
                        O estado de carga (SOC) da bateria fora dos limites.
                    </li>
                    <li>A temperatura fora dos limites.</li>
                </ul>,
            ],
            [
                "Recebo os alertas por e-mail ou no celular?",
                <p key="a">
                    Ainda não. Eles aparecem só no painel. Não dependa do Aton
                    como único aviso de uma situação de risco.
                </p>,
            ],
            [
                "Qual é a diferença entre reconhecer e resolver?",
                <p key="a">
                    Reconhecer registra que alguém viu o alerta. Ele se resolve
                    sozinho quando a situação volta ao normal. Um alerta crítico
                    continua visível até ser reconhecido.
                </p>,
            ],
        ],
    },
    {
        id: "plans",
        title: "Planos de energia",
        questions: [
            [
                "Aprovar um plano muda algo na bateria?",
                <p key="a">
                    Não. O plano é uma recomendação simulada, e nenhum comando é
                    enviado. A aprovação fica registrada em seu nome.
                </p>,
            ],
            [
                "Por que a instalação ainda não tem um plano?",
                <>
                    <p>A página Planos diz o que falta. São necessários:</p>
                    <ul>
                        <li>uma tarifa em vigor;</li>
                        <li>
                            um inversor ou painel e um consumo, com ao menos um
                            dia completo de leituras;
                        </li>
                        <li>
                            uma bateria com capacidade, limites de SOC e de
                            potência, e leitura em dia;
                        </li>
                        <li>
                            uma conexão à rede com limites de importação e de
                            exportação.
                        </li>
                    </ul>
                </>,
            ],
        ],
    },
]

const Questions = ({ items }: { items: Question[] }) => (
    <div className="border-t border-border">
        {items.map(([question, answer]) => (
            <details key={question} className="group border-b border-border">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-control py-3 text-label [&::-webkit-details-marker]:hidden">
                    {question}
                    <ChevronDown
                        size={16}
                        strokeWidth={1.5}
                        aria-hidden
                        className="flex-none transition-transform duration-(--duration-base) ease-out group-open:rotate-180"
                    />
                </summary>
                <div className="grid gap-2 pb-4 text-text-secondary [&_strong]:font-medium [&_strong]:text-ink [&_ul]:grid [&_ul]:list-disc [&_ul]:gap-1 [&_ul]:pl-5">
                    {answer}
                </div>
            </details>
        ))}
    </div>
)

export default function HelpPage() {
    return (
        <PublicPage
            title="Central de Ajuda"
            lead="Respostas para começar a usar o Aton, conectar equipamentos e entender o que o painel mostra."
        >
            <Sections
                items={[
                    ...TOPICS.map(({ id, title, questions }) => ({
                        id,
                        title,
                        body: <Questions items={questions} />,
                    })),
                    {
                        id: "contact",
                        title: "Não encontrou a resposta?",
                        body: (
                            <p className="text-text-secondary">
                                Se algo não responde, veja primeiro Saúde do
                                sistema, no painel. Para outras dúvidas, fale
                                com o responsável em{" "}
                                <a href={CONTACT_URL} className="text-ink">
                                    caiothedev.com
                                </a>
                                . Para pedidos sobre os seus dados, veja a{" "}
                                <Link href="/privacy" className="text-ink">
                                    Política de Privacidade
                                </Link>
                                .
                            </p>
                        ),
                    },
                ]}
            />
        </PublicPage>
    )
}
