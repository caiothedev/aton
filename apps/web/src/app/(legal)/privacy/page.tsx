import Link from "next/link"
import { PublicPage } from "@/_components/layout/PublicPage"
import { Prose, Sections, type Section } from "@/_components/layout/Sections"
import { CONTACT_URL, pageMetadata } from "@/_lib/shared/site.ts"

export const metadata = pageMetadata({
    path: "/privacy",
    title: "Política de Privacidade",
    description:
        "Quais dados o Aton guarda, para quê, por quanto tempo, quem pode vê-los e como exercer os seus direitos.",
})

const SECTIONS: Section[] = [
    {
        id: "controller",
        title: "Quem é responsável",
        body: (
            <Prose>
                <p>
                    O Aton é mantido por Caio Oliveira (caiothedev), que
                    responde pelos dados das contas. Fale com ele em{" "}
                    <a href={CONTACT_URL} className="text-ink">
                        caiothedev.com
                    </a>
                    .
                </p>
                <p>
                    Quem administra uma organização decide quais instalações,
                    equipamentos e pessoas fazem parte dela, e responde por ter
                    autorização para isso.
                </p>
            </Prose>
        ),
    },
    {
        id: "data",
        title: "Quais dados são guardados",
        body: (
            <Prose>
                <ul>
                    <li>
                        <strong>Conta:</strong> nome, e-mail e senha. Da senha,
                        fica apenas um código que não permite lê-la de volta.
                    </li>
                    <li>
                        <strong>Sessão:</strong> quando você entrou e até quando
                        o acesso vale.
                    </li>
                    <li>
                        <strong>Participação:</strong> as organizações de que
                        você faz parte e o seu papel em cada uma.
                    </li>
                    <li>
                        <strong>Atividade:</strong> alterações em cadastros,
                        alertas reconhecidos e planos decididos, com autor e
                        horário.
                    </li>
                    <li>
                        <strong>Leituras dos equipamentos:</strong> potência,
                        energia, estado de carga, temperatura, tensão e
                        frequência.
                    </li>
                    <li>
                        <strong>Registros técnicos:</strong> rota acessada,
                        horário, resultado e endereço de rede de cada requisição
                        ao servidor.
                    </li>
                </ul>
                <p>
                    As leituras de consumo de uma residência podem revelar
                    hábitos de quem mora nela. Por isso, são tratadas como dados
                    pessoais quando puderem ser ligadas a alguém.
                </p>
            </Prose>
        ),
    },
    {
        id: "purposes",
        title: "Para que são usados",
        body: (
            <Prose>
                <ul>
                    <li>
                        Prestar o serviço: identificar você, mostrar o painel e
                        calcular alertas e planos de energia.
                    </li>
                    <li>
                        Proteger as contas: limitar tentativas de acesso e
                        registrar quem alterou o quê.
                    </li>
                    <li>Encontrar e corrigir falhas.</li>
                </ul>
                <p>
                    As bases legais são a execução do serviço que você pediu e o
                    legítimo interesse em mantê-lo seguro, previstas na Lei
                    Geral de Proteção de Dados (LGPD). Os dados não são vendidos
                    nem usados para publicidade.
                </p>
            </Prose>
        ),
    },
    {
        id: "sharing",
        title: "Quem pode ver",
        body: (
            <Prose>
                <ul>
                    <li>
                        <strong>Membros da mesma organização</strong> veem o seu
                        nome, e-mail e papel, além das instalações dela.
                    </li>
                    <li>
                        <strong>Proprietários e administradores</strong> também
                        veem o registro de alterações.
                    </li>
                    <li>
                        <strong>Outras organizações</strong> não têm acesso a
                        nada disso.
                    </li>
                </ul>
                <p>
                    Os e-mails de confirmação, senha e convite são entregues
                    pela <strong>Resend</strong>, que recebe o endereço de
                    destino e o texto da mensagem.
                </p>
                <p>
                    O responsável pelo Aton pode acessar os dados quando for
                    necessário para operar o serviço ou cumprir a lei.
                </p>
            </Prose>
        ),
    },
    {
        id: "cookies",
        title: "Cookies",
        body: (
            <Prose>
                <p>
                    O Aton usa um único cookie, <strong>aton_session</strong>,
                    que mantém você na conta. Ele guarda só um código cifrado,
                    não pode ser lido por scripts da página e vale por até 12
                    horas. Não há cookies de publicidade nem de análise de uso.
                </p>
            </Prose>
        ),
    },
    {
        id: "retention",
        title: "Por quanto tempo",
        body: (
            <Prose>
                <ul>
                    <li>
                        <strong>Sessão:</strong> até 12 horas.
                    </li>
                    <li>
                        <strong>Convites:</strong> o e-mail de quem foi
                        convidado fica até o convite ser aceito ou cancelado.
                    </li>
                    <li>
                        <strong>Leituras detalhadas:</strong> 365 dias. Os
                        resumos por hora ficam depois disso, para o histórico.
                    </li>
                    <li>
                        <strong>Planos de energia sem decisão:</strong> 30 dias.
                    </li>
                    <li>
                        <strong>Conta, participação e atividade:</strong>{" "}
                        enquanto a conta ou a organização existir, ou até um
                        pedido de exclusão ser atendido.
                    </li>
                </ul>
            </Prose>
        ),
    },
    {
        id: "security",
        title: "Como são protegidos",
        body: (
            <Prose>
                <p>
                    As senhas ficam separadas do restante dos dados. O acesso a
                    cada organização é verificado na API e de novo no banco, e
                    cada equipamento usa a própria credencial.
                </p>
                <p>
                    Ainda não há segundo fator de autenticação. Use uma senha
                    longa que você não usa em outro lugar.
                </p>
            </Prose>
        ),
    },
    {
        id: "rights",
        title: "Os seus direitos",
        body: (
            <Prose>
                <p>
                    Pela LGPD, você pode pedir a confirmação de que os seus
                    dados são tratados, o acesso a eles, a correção, a
                    portabilidade, a exclusão e informações sobre
                    compartilhamento. Também pode se opor a um uso e reclamar à
                    Autoridade Nacional de Proteção de Dados (ANPD).
                </p>
                <p>
                    O painel ainda não tem opções para alterar ou excluir a
                    conta. Faça o pedido em{" "}
                    <a href={CONTACT_URL} className="text-ink">
                        caiothedev.com
                    </a>
                    . Pode ser preciso confirmar que a conta é sua.
                </p>
            </Prose>
        ),
    },
    {
        id: "changes",
        title: "Mudanças nesta política",
        body: (
            <Prose>
                <p>
                    A data no topo mostra a última atualização. O uso do serviço
                    segue também os{" "}
                    <Link href="/terms" className="text-ink">
                        Termos de Uso
                    </Link>
                    .
                </p>
            </Prose>
        ),
    },
]

export default function PrivacyPage() {
    return (
        <PublicPage
            context={
                <>
                    Última atualização:{" "}
                    <time dateTime="2026-12-29">29 de dezembro de 2026</time>
                </>
            }
            title="Política de Privacidade"
            lead="Quais dados o Aton guarda, para que servem, quem pode vê-los e o que você pode pedir sobre eles."
        >
            <Sections items={SECTIONS} />
        </PublicPage>
    )
}
