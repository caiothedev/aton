# Modelo de ameaças - ᴘᴛ

O que o Aton protege, de quem, e o que ainda não está protegido. Atualize este documento junto com qualquer mudança em autenticação, permissões, rede ou segredos.

## O que vale proteger

| Bem                          | Se for exposto ou alterado                                          |
| ---------------------------- | ------------------------------------------------------------------- |
| Telemetria de uma instalação | Revela rotina: quando há gente, quando a casa está vazia            |
| Credencial de um equipamento | Leituras falsas naquele equipamento, que distorcem alertas e planos |
| Conta de uma pessoa          | Tudo o que o papel dela permite nas organizações dela               |
| Segredos do servidor         | Acesso ao banco, assinatura de tokens em nome de qualquer pessoa    |
| Histórico e cadastros        | Perda de dados que não voltam                                       |

Hoje nenhum caminho envia comandos a equipamentos. Quando houver, este documento precisa ser refeito antes.

## Fronteiras

1. **Internet → dashboard e API.** Qualquer pessoa chega aqui.
2. **Equipamento → EMQX.** O equipamento fica no local do cliente: a credencial dele pode ser extraída.
3. **Entre serviços.** A rede do Compose. Quem está nela já invadiu um container.
4. **Serviços → banco.** Um papel por serviço, só com o que ele usa.

## Ameaças e respostas

### Contas

| Ameaça                                    | Resposta                                                                                        |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Adivinhar senhas                          | 10 erros por conta e endereço, 100 por endereço e 100 por conta, a cada 15 minutos              |
| Trancar a conta de alguém errando a senha | O limite por conta não vale para endereços de onde a pessoa entrou nos últimos 30 dias          |
| Falsificar o próprio endereço             | `X-Forwarded-For` só vale atrás de um proxy, e a API só o aceita do dashboard, que prova quem é |
| Usar o e-mail de outra pessoa             | Sem confirmar o e-mail, não se cria organização nem se convida                                  |
| Descobrir quem tem conta                  | Pedir uma senha nova responde sempre igual. **Criar conta ainda revela** se o e-mail já existe  |
| Roubar o link de senha ou de convite      | Vale 1 hora (senha) ou 7 dias (convite), uma vez; o banco guarda só o hash                      |
| Roubar a sessão por um script na página   | Cookie `HttpOnly` cifrado, CSP com nonce; os tokens não chegam ao navegador                     |
| Agir pelo navegador de quem está na conta | `Origin` conferido em toda escrita e cookie `SameSite=Lax`                                      |
| Continuar com uma sessão antiga           | 1 hora parada ou 12 horas ao todo, conferidas no banco. Sair e trocar a senha encerram na hora  |

### Organizações

| Ameaça                            | Resposta                                                                               |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| Ler dados de outra organização    | Conferido na API e de novo no banco, por RLS                                           |
| Aumentar o próprio papel          | Só proprietários mexem em proprietários, inclusive nos convites. A regra está no banco |
| Aceitar o convite de outra pessoa | Exige o token e uma conta com o mesmo e-mail                                           |
| Negar o que fez                   | Auditoria gravada por gatilhos, na mesma transação da mudança                          |
| Usar os convites para mandar spam | 30 por hora em cada organização, e só com o e-mail confirmado                          |

### Equipamentos

| Ameaça                                 | Resposta                                                                                        |
| -------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Publicar por outro equipamento         | A credencial só publica no próprio tópico; ninguém além da ingestão lê                          |
| Continuar usando uma credencial vazada | Trocar ou revogar derruba a conexão aberta                                                      |
| Enviar leituras de outro tipo          | O processador recusa, e a instalação recebe o alerta de leituras inválidas                      |
| Inundar a plataforma                   | 100 mensagens e 1 MB por segundo em cada conexão, e 200 conexões novas por segundo              |
| Enviar valores absurdos                | Contrato com faixas; leituras de mais de 5 minutos no futuro ou 5 anos no passado são recusadas |

Um equipamento comprometido ainda pode mentir dentro das faixas: a plataforma não tem como saber.

### Rede e servidor

| Ameaça                                  | Resposta                                                                                                               |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Escutar ou alterar o tráfego            | TLS com certificado conferido em MQTT, Kafka, PostgreSQL, EMQX e API ([ADR-020](../decisions/ADR-020-internal-tls.md)) |
| Tomar um serviço e alcançar o resto     | Containers sem privilégios e só de leitura; um papel de banco por serviço                                              |
| Usar a chave da API para mandar no EMQX | A chave só alcança as conexões, não a configuração nem as credenciais                                                  |
| Ler as métricas                         | Pedem um token. As verificações de saúde não, e só dizem se o serviço está no ar                                       |
| Dependência com falha conhecida         | Dependabot e verificação semanal; versões fixas                                                                        |
| Perder o banco                          | Backup diário com restauração testada a cada mudança                                                                   |

## O que ainda está exposto

Em ordem de importância:

1. **Sem segundo fator.** Uma senha vazada dá acesso à conta.
2. **O Redpanda não pede credencial.** O TLS impede a escuta, mas quem estiver na rede interna lê e publica eventos. Faltam SASL e permissões por tópico.
3. **Sessões em claro no banco.** Quem ler `auth.sessions` entra nas contas ativas. Elas ficam fora do backup.
4. **Backups sem cifra.** Guardam a telemetria, os e-mails e os hashes das senhas. Cifre o disco ou o destino.
5. **Senhas nas variáveis de ambiente.** Quem controla o Docker as lê. Em produção, use um cofre.
6. **Um access token vazado vale até vencer**, em até 5 minutos.
7. **Criar conta revela se um e-mail já tem conta.**
8. **O limite geral da API é por instância.** Com várias, o total cresce junto. Os de senha, conta e e-mail são compartilhados.
9. **Sem proteção contra ataques de volume.** Precisa vir da rede, na frente do proxy.
10. **As métricas saem em HTTP**, com o token em claro. No Compose, só este computador as alcança.
