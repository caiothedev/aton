import Link from "next/link"
import { PublicPage } from "@/_components/layout/PublicPage"
import { Prose, Sections, type Section } from "@/_components/layout/Sections"
import { CONTACT_URL, pageMetadata } from "@/_lib/shared/site.ts"

export const metadata = pageMetadata({
    path: "/terms",
    title: "Termos de Uso",
    description:
        "As condições para usar o Aton: conta, organizações, uso permitido, limites do serviço e responsabilidades.",
})

const SECTIONS: Section[] = [
    {
        id: "service",
        title: "O serviço",
        body: (
            <Prose>
                <p>
                    O Aton recebe leituras de equipamentos de energia e as
                    mostra em um painel, com histórico, alertas e recomendações.
                    Ele é mantido por Caio Oliveira (caiothedev).
                </p>
                <p>
                    O serviço está em desenvolvimento e ainda não tem uma versão
                    estável. Parte dos dados exibidos pode vir de um simulador.
                </p>
                <p>Ao criar uma conta, você concorda com estes termos.</p>
            </Prose>
        ),
    },
    {
        id: "account",
        title: "A sua conta",
        body: (
            <Prose>
                <ul>
                    <li>
                        Informe um nome e um e-mail que sejam seus e mantenha a
                        senha em segredo.
                    </li>
                    <li>
                        A conta é pessoal. O que for feito com ela fica
                        registrado em seu nome.
                    </li>
                    <li>
                        Avise o responsável se suspeitar que outra pessoa entrou
                        na sua conta.
                    </li>
                </ul>
            </Prose>
        ),
    },
    {
        id: "organizations",
        title: "Organizações e equipamentos",
        body: (
            <Prose>
                <p>
                    Proprietários e administradores escolhem quem participa da
                    organização e com qual papel. Eles precisam ter autorização
                    para conectar os equipamentos e para tratar os dados que
                    eles enviam.
                </p>
                <p>
                    Os dados das instalações continuam sendo de quem os envia. O
                    Aton os usa somente para prestar o serviço, como descreve a{" "}
                    <Link href="/privacy" className="text-ink">
                        Política de Privacidade
                    </Link>
                    .
                </p>
            </Prose>
        ),
    },
    {
        id: "use",
        title: "Uso permitido",
        body: (
            <Prose>
                <p>Ao usar o Aton, você não pode:</p>
                <ul>
                    <li>
                        tentar acessar contas, organizações ou equipamentos sem
                        autorização;
                    </li>
                    <li>
                        enviar leituras falsas em nome de um equipamento de
                        outra pessoa;
                    </li>
                    <li>
                        sobrecarregar o serviço ou contornar os seus limites;
                    </li>
                    <li>usar o serviço para algo ilegal.</li>
                </ul>
            </Prose>
        ),
    },
    {
        id: "limits",
        title: "O que o Aton não faz",
        body: (
            <Prose>
                <ul>
                    <li>
                        <strong>Não controla equipamentos.</strong> Os planos de
                        energia são recomendações simuladas, e aprovar um deles
                        não envia comando nenhum.
                    </li>
                    <li>
                        <strong>Não substitui sistemas de proteção.</strong> Não
                        o use como único meio de detectar incêndio, choque,
                        sobrecarga ou outra situação de risco.
                    </li>
                    <li>
                        <strong>Não garante economia.</strong> Custos e
                        previsões são estimativas, feitas com as tarifas e os
                        limites cadastrados.
                    </li>
                    <li>
                        <strong>Não substitui um profissional.</strong> Decisões
                        sobre a instalação elétrica cabem a alguém habilitado.
                    </li>
                </ul>
            </Prose>
        ),
    },
    {
        id: "availability",
        title: "Disponibilidade",
        body: (
            <Prose>
                <p>
                    O serviço pode mudar, ficar fora do ar ou perder leituras, e
                    não há garantia de disponibilidade nesta fase. Mantenha uma
                    cópia dos dados de que você depende.
                </p>
            </Prose>
        ),
    },
    {
        id: "liability",
        title: "Responsabilidade",
        body: (
            <Prose>
                <p>
                    Na medida permitida pela lei, o responsável pelo Aton não
                    responde por prejuízos causados por uso contrário a estes
                    termos, por leituras incorretas enviadas pelos equipamentos
                    ou por decisões tomadas só com base nas estimativas do
                    painel.
                </p>
                <p>
                    Nada aqui limita direitos que a lei garante a você, como os
                    do Código de Defesa do Consumidor.
                </p>
            </Prose>
        ),
    },
    {
        id: "termination",
        title: "Encerramento",
        body: (
            <Prose>
                <p>
                    Você pode deixar de usar o Aton a qualquer momento e pedir a
                    exclusão da conta pelo contato abaixo. Uma conta que
                    descumpra estes termos pode ser suspensa ou encerrada.
                </p>
            </Prose>
        ),
    },
    {
        id: "changes",
        title: "Mudanças e contato",
        body: (
            <Prose>
                <p>
                    Estes termos podem mudar, e a data no topo mostra a última
                    atualização. Eles seguem as leis do Brasil.
                </p>
                <p>
                    Dúvidas e pedidos:{" "}
                    <a href={CONTACT_URL} className="text-ink">
                        caiothedev.com
                    </a>
                    .
                </p>
            </Prose>
        ),
    },
]

export default function TermsPage() {
    return (
        <PublicPage
            context={
                <>
                    Última atualização:{" "}
                    <time dateTime="2026-12-29">29 de dezembro de 2026</time>
                </>
            }
            title="Termos de Uso"
            lead="As condições para usar o Aton, incluindo o que ele não faz e o que se espera de quem o usa."
        >
            <Sections items={SECTIONS} />
        </PublicPage>
    )
}
