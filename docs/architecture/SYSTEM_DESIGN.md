# Arquitetura - ᴘᴛ

Descreve o que está implementado. A arquitetura-alvo está na seção 5 do [planejamento](../PLANEJAMENTO.md).

## Fluxo de uma leitura

1. O simulador publica em `aton/v1/{organization}/{site}/{asset}/telemetry`, QoS 1.
2. O EMQX autentica o equipamento pelo cadastro no banco, só aceita o tópico dele e entrega à ingestão.
3. A ingestão valida o contrato e o relógio, acrescenta `ingested_at` e a identidade extraída do tópico, e publica em `telemetry.validated`. Mensagens inválidas vão para `telemetry.rejected` com o motivo.
4. O processador lê em lotes de até 500, valida de novo e grava em uma transação as leituras e o estado atual dos equipamentos.
5. Só então confirma os offsets.

## Garantias

| Ponto                 | Mecanismo                                                                    |
| --------------------- | ---------------------------------------------------------------------------- |
| EMQX → ingestão       | Sessão persistente; PUBACK só depois do ack do Redpanda                      |
| Ingestão → Redpanda   | Produtor idempotente, `acks=all`, repetição automática                       |
| Redpanda → banco      | Offset confirmado só depois do commit                                        |
| Efeito único no banco | Chave primária com equipamento, `occurred_at` e `event_id`                   |
| Ordem                 | Por equipamento, pela chave de partição. A consulta ordena por `occurred_at` |

A entrega é **at-least-once**; o que é único é o efeito no banco. Tópicos podem conter duplicatas, e um consumer novo precisa da própria idempotência.

Falhas temporárias do banco são repetidas indefinidamente, com backoff exponencial e jitter. Isso para o consumo e aumenta o lag, sem descartar dados. Só erros nos próprios valores (SQLSTATE 22 e 23) e registros fora do contrato vão para a DLQ, para que um registro ruim não trave a partição.

## API

Fastify em `apps/api`, separada do fluxo de telemetria: os dois só dividem o banco e o cadastro de equipamentos, que o EMQX consulta a cada conexão.

1. O cliente entra em `/api/auth` e recebe uma sessão, que troca por access tokens de 5 minutos. Veja o [ADR-017](../decisions/ADR-017-own-accounts.md).
2. A API valida o token e abre uma transação em nome do usuário.
3. A rota verifica o papel na organização, e as políticas do banco repetem a verificação.

| Papel      | Ver | Reconhecer alertas e decidir planos | Alterar cadastros | Gerir membros           |
| ---------- | --- | ----------------------------------- | ----------------- | ----------------------- |
| `owner`    | Sim | Sim                                 | Sim               | Todos                   |
| `admin`    | Sim | Sim                                 | Sim               | Todos, menos os `owner` |
| `operator` | Sim | Sim                                 | Não               | Não                     |
| `viewer`   | Sim | Não                                 | Não               | Não                     |

Cadastros são organização, instalações, equipamentos, credenciais e tarifas. Só `owner` e `admin` veem a auditoria, que gatilhos no banco gravam na transação de cada mudança; a API não consegue alterá-la nem pulá-la.

Qualquer membro pode sair, mas a organização nunca fica sem `owner`. Erros têm `code`, `message` e `request_id`, que também aparece nos logs.

## Dashboard

O navegador fala só com o servidor do dashboard, que usa a API em nome da pessoa. O navegador tem apenas um cookie, com a sessão cifrada. As páginas leem a API no servidor; o que sai do navegador passa por `/api/v1` do dashboard. A decisão está no [ADR-015](../decisions/ADR-015-web-session.md).

A Visão geral acompanha o tempo real:

- Uma conexão sem nenhum evento por 25 segundos é trocada por outra. Depois de 5 segundos sem conexão, a tela avisa e mostra todos os valores como atrasados.
- Abas escondidas fecham a conexão delas, porque o navegador só permite seis por endereço.
- No fluxo de energia, o que entra na instalação tem a cor da fonte; o que sai usa a tinta, porque já é uma mistura.
- Com inversores cadastrados, a geração solar é a soma deles, sem os painéis. Com uma conexão à rede, vale ela, e não o medidor. Somar os dois contaria a mesma energia duas vezes.
- Se falta a leitura de um equipamento, a fonte aparece sem dados, e não com a soma do resto.

As páginas de energia mostram um período, que fica no endereço e segue o fuso da instalação:

- Um dia usa as leituras. Semana e 30 dias usam médias por hora, e o ano, só a energia por mês. Um dia com mais de 3.000 leituras em algum equipamento também usa as médias.
- A linha para quando o equipamento passa do prazo dele sem enviar leitura. Nas médias, para em cada hora sem leitura.
- A potência de vários equipamentos é somada em intervalos fixos. Onde falta algum deles, não há soma.
- A energia vem dos contadores. Se um deles volta atrás, o total aparece como parcial.
- A bateria não envia contador de energia, então o Histórico não a inclui e avisa isso.

Nas páginas que alteram algo:

- Quem decide é a API. O dashboard só deixa de mostrar o que o papel da pessoa não permite, e mostra a mensagem da API quando ela recusa.
- A senha de um equipamento aparece uma vez, na janela que a emitiu, e não fica na página.
- Os alertas pendentes chegam em tempo real. O histórico é uma consulta comum, com filtro por severidade.
- As alterações aparecem no fuso das instalações, ou em UTC se elas tiverem fusos diferentes.
- Uma pessoa entra na organização por um convite enviado ao e-mail dela, ou pelo ID, que ela copia do próprio dashboard. A decisão está no [ADR-019](../decisions/ADR-019-transactional-email.md).

## Consultas de telemetria

| Consulta     | Origem                          | Limite por requisição         |
| ------------ | ------------------------------- | ----------------------------- |
| `state`      | Última leitura, em tabela comum | 100 equipamentos              |
| `readings`   | Leituras, guardadas por 1 ano   | 7 dias, em páginas de 1.000   |
| `aggregates` | Agregados horários, sem prazo   | 31 dias por hora, 366 por dia |

- **Estado:** `current` quando a última leitura está dentro de `stale_after_seconds`, `stale` quando é mais antiga e `unavailable` quando nunca houve uma. Vale o `occurred_at`: uma leitura atrasada não substitui a mais nova.
- **Dias:** seguem o fuso da instalação e são somados a partir das horas.
- **Limites dos agregados:** o primeiro período e a hora em que `to` cai vêm inteiros, porque os agregados são guardados por hora.
- **Energia:** é o avanço do contador desde a leitura anterior ao período. Depois de uma falha de comunicação, a energia de todo o intervalo aparece na hora da volta. Se o contador voltou atrás, o valor é `null`, porque não há como saber.
- **Leituras atrasadas:** aparecem em `readings` na hora, e em `aggregates` em até 15 minutos.

## Tempo real

`GET /organizations/{id}/sites/{id}/stream` mantém uma conexão aberta por instalação, em Server-Sent Events:

| Evento          | Conteúdo                                                 |
| --------------- | -------------------------------------------------------- |
| `state`         | Estado de um equipamento, igual ao da rota `state`       |
| `alert`         | Um alerta, igual ao da rota `alerts`                     |
| `ping`          | Nada mudou nos últimos 10 segundos                       |
| `ready`         | O retrato inicial terminou; daqui em diante, só mudanças |
| `token_expired` | O token venceu e a conexão vai fechar                    |

O retrato inicial traz os alertas não resolvidos e os críticos que ninguém reconheceu. O banco avisa a API de que algo mudou, e ela relê o estado com as permissões do usuário. Quem perde o acesso é desconectado em até 10 segundos. Uma queda do banco também fecha as conexões; o cliente reconecta e recebe o retrato completo. A decisão está no [ADR-014](../decisions/ADR-014-real-time-updates.md).

## Alertas

O `alert-monitor` compara a cada 5 segundos o estado atual dos equipamentos com os limites cadastrados neles.

| Regra                      | Severidade | Condição                                                      |
| -------------------------- | ---------- | ------------------------------------------------------------- |
| `communication_lost`       | Atenção    | Última leitura mais antiga que `stale_after_seconds`          |
| `invalid_readings`         | Atenção    | Mensagem recusada nos últimos 10 minutos                      |
| `soc_out_of_range`         | Atenção    | SOC fora de `min_soc_percent` e `max_soc_percent`             |
| `temperature_out_of_range` | Crítica    | Temperatura fora de `min_temperature_c` e `max_temperature_c` |

- Sem limite cadastrado, a regra não se aplica.
- Um alerta é resolvido após 60 segundos sem a condição. Se o dado está atrasado, o de valor continua como estava.
- Um equipamento que nunca comunicou, ou com a credencial revogada, não gera alerta de comunicação.
- `owner`, `admin` e `operator` reconhecem alertas, e isso fica na auditoria.

Cada mudança grava um evento na tabela `outbox`, na mesma transação. O `outbox-relay` os publica em `alert.events`. Com o Redpanda fora do ar, eles esperam no banco. A decisão está no [ADR-013](../decisions/ADR-013-alerts-and-outbox.md).

## Planos de energia

O `energy-planner` calcula, a cada hora, um plano de 24 horas para a bateria de cada instalação, em intervalos de 15 minutos. **É uma recomendação simulada: aprovar não envia comando nenhum.** A decisão está no [ADR-008](../decisions/ADR-008-forecasting-and-optimization.md).

1. Ele lê do banco o cadastro, a tarifa, a última leitura da bateria e até 14 dias de médias por hora.
2. Prevê geração e consumo, testando os modelos nos dias anteriores e usando o de menor erro.
3. Calcula o plano de menor custo e, com a mesma previsão, o custo do autoconsumo.
4. Grava tudo na mesma transação que expira a proposta anterior.

Uma instalação precisa de:

- tarifa em vigor;
- um inversor ou painel e um consumo, com ao menos um dia completo de leituras;
- uma bateria, com capacidade, limites de SOC e de potência, e com leitura em dia;
- uma conexão à rede, com os limites de importação e exportação.

Quando falta algo, `GET /organizations/{id}/sites/{id}/planning` diz o quê, e a análise se repete a cada 5 minutos.

| Estado      | Significado                                                        |
| ----------- | ------------------------------------------------------------------ |
| `proposed`  | À espera de uma decisão. Há no máximo um por instalação            |
| `approved`  | Alguém aprovou. Vale até o fim do prazo, mesmo com propostas novas |
| `cancelled` | Alguém cancelou, antes ou depois de aprovar                        |
| `expired`   | Outra proposta o substituiu, ou o prazo dele acabou                |

- Só um plano aprovado pode estar em vigor por instalação. Para trocar, é preciso cancelar o anterior.
- `owner`, `admin` e `operator` decidem, e isso fica na auditoria. Quem não recebe uma decisão é apagado depois de 30 dias.
- Um dia é um bloco de 24 horas contado para trás a partir da hora atual. Se falta alguma hora de algum equipamento, o dia inteiro fica fora da previsão.
- A faixa de incerteza vem dos erros do teste na mesma hora e nas vizinhas.

## Saúde do sistema

`GET /system/health` diz quais serviços respondem, e a página Saúde do sistema a consulta a cada 10 segundos, só com a aba à vista.

| Estado        | Significado                                       |
| ------------- | ------------------------------------------------- |
| `ok`          | Responde e está pronto                            |
| `not_ready`   | Responde, mas falta algo de que ele depende       |
| `unreachable` | Não respondeu em 6 segundos, ou está fora da rede |

- A API pergunta a cada serviço pela rede interna, e o resultado vale por 5 segundos para todos.
- Vale para a plataforma inteira: qualquer pessoa com conta vê a mesma lista, que só tem nomes e estados. Endereços e motivos ficam nos logs de cada serviço.
- A rota não usa o banco, mas entrar e renovar o acesso usam. Com o banco fora do ar, a página já aberta mostra a falha por até 5 minutos; depois, avisa que não consegue verificar.
- Latência, filas e _consumer lag_ não aparecem; continuam só nas métricas.

## Limites de uso

| O quê                                          | Limite                                         | Onde é contado |
| ---------------------------------------------- | ---------------------------------------------- | -------------- |
| Mensagens de uma conexão de equipamento        | 100 por segundo, com folga de 5.000            | EMQX           |
| Bytes de uma conexão de equipamento            | 1 MB por segundo                               | EMQX           |
| Conexões novas                                 | 200 por segundo                                | EMQX           |
| Requisições de uma pessoa à API                | 1.200 por minuto, em `API_REQUESTS_PER_MINUTE` | Cada instância |
| Tokens recusados de um endereço                | 300 por minuto                                 | Cada instância |
| Senhas erradas de uma conta em um endereço     | 10 em 15 minutos                               | Banco          |
| Senhas erradas de um endereço, ou de uma conta | 100 em 15 minutos                              | Banco          |
| Contas criadas de um endereço                  | 20 em 15 minutos                               | Banco          |
| E-mails de senha ou confirmação para uma conta | 5 em 15 minutos                                | Banco          |
| Convites de uma organização                    | 30 por hora                                    | Banco          |

Um equipamento acima do limite não perde mensagens: o EMQX para de ler, e ele espera. A API responde `429` com `Retry-After`. A decisão está no [ADR-021](../decisions/ADR-021-shared-sessions-and-limits.md).

## Backup e recuperação

- **O que se perde (RPO):** com o backup diário, até 24 horas de cadastros, tarifas, decisões e contas. A telemetria não: a restauração reprocessa os eventos desde o backup, que ficam 7 dias no Redpanda. Se ele também se perder, vale o mesmo limite de 24 horas.
- **Quanto demora (RTO):** a meta é voltar em 1 hora. Medido em 30/12/2026 com `npm run restore`, em um notebook com Core i7-13620H e Docker Desktop: 36 segundos para 30 mil leituras (22 MB), quase tudo parando e subindo os serviços. O tempo de cópia cresce com a base, e **bases maiores ainda não foram medidas**.
- Um teste de integração restaura um backup a cada mudança e confere as linhas, o acesso, as permissões e a telemetria posterior.
- O `.env` não está no backup. Sem a `AUTH_SECRET`, os dados voltam, mas é preciso apagar a chave que assina os tokens.

## Backpressure

O EMQX mantém até 1.000 mensagens sem confirmação com a ingestão, e esse é o limite do que ela guarda em memória. O restante espera na fila do broker, com até 100.000 mensagens.

Essa fila vive na sessão, e o EMQX encerra sessões que passam de `force_shutdown`, descartando tudo o que elas guardam. Com o limite padrão, uma rajada de cinco simulações simultâneas perdeu mais da metade das mensagens já confirmadas ao dispositivo. O limite de memória foi elevado para 1 GB, e a mesma rajada passou inteira. A fila cheia, com 100.000 mensagens, ainda não foi testada.

## Recuperação do consumo

Quando o processador termina normalmente, as partições são liberadas na hora. Se ele é morto, elas ficam presas até a sessão do grupo expirar, em 10 segundos.

## Relógios

Leituras até 5 minutos no futuro são aceitas, para tolerar pequenas diferenças de relógio. Atrasadas são aceitas em qualquer ordem, até 5 anos: além disso é relógio quebrado, e cada dia distinto criaria um chunk no banco.

## Limitações conhecidas

- **Reiniciar o EMQX perde o que está na memória dele**, inclusive mensagens já confirmadas ao dispositivo. O mesmo ocorre se a fila de 100.000 encher ou se a ingestão ficar mais de 2 horas fora.
- Com o banco fora do ar, nenhum equipamento novo conecta; os já conectados continuam.
- Uma conexão aberta no instante exato da troca da senha pode escapar da derrubada.
- Instalações e equipamentos não podem ser removidos, só ter a credencial revogada.
- Tarifas não consideram feriados nem bandeiras.
- Alertas não avisam ninguém fora da API, e os limites de potência ainda não geram alertas.
- Falhas da própria plataforma, como registros na DLQ, aparecem só nas métricas.
- A bateria não informa contador de energia; os agregados dela trazem só a potência.
- Em fusos com fração de hora, os limites do dia nos agregados têm até 45 minutos de erro, porque os agregados são por hora cheia em UTC.
- Leituras com mais de 360 dias de atraso não entram nos agregados e são apagadas pela retenção.
- O descarte de mensagens na fila do EMQX não aparece em nenhuma métrica do projeto.
- Não há segundo fator de autenticação, nem troca de senha ou de e-mail por dentro da conta: só pelo link de "Esqueci a senha".
- O Redpanda não pede credencial. O TLS impede a escuta, mas qualquer cliente da rede interna lê e publica.
- Os backups não são cifrados. O que mais está exposto fica no [modelo de ameaças](THREAT_MODEL.md).
- Contas não podem ser apagadas pela tela.
- Redpanda com um nó e replicação 1: não tolera a perda do disco.
- Uma única instância de ingestão. O processador escala até o número de partições.
- Mesmo `event_id` com outro `occurred_at` conta como leitura diferente, porque a hypertable exige a coluna de tempo na chave.
- O planejamento atende instalações com uma só bateria.
- O custo de um plano vem da previsão. O custo realizado ainda não é comparado com ele.
- Uma única instância do `energy-planner`: duas calculariam os mesmos planos.
- Sem tracing, Prometheus ou Grafana; os serviços já expõem `/metrics`.
- A Saúde do sistema não guarda histórico nem avisa ninguém, e com réplicas do processador verifica só o principal.
