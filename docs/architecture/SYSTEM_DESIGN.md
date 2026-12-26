# Arquitetura

Descreve o que está implementado. A arquitetura-alvo está na seção 5 do
[planejamento](../PLANEJAMENTO.md).

## Fluxo de uma leitura

1. O simulador publica em `aton/v1/{organization}/{site}/{asset}/telemetry`, QoS 1.
2. O EMQX autentica o equipamento, só aceita o tópico dele e entrega à ingestão.
3. A ingestão valida o contrato e o relógio, acrescenta `ingested_at` e a
   identidade extraída do tópico, e publica em `telemetry.validated`. Mensagens
   inválidas vão para `telemetry.rejected` com o motivo.
4. O processador lê em lotes de até 500, valida de novo e grava em uma transação.
5. Só então confirma os offsets.

## Garantias

| Ponto                 | Mecanismo                                                                    |
| --------------------- | ---------------------------------------------------------------------------- |
| EMQX → ingestão       | Sessão persistente; PUBACK só depois do ack do Redpanda                      |
| Ingestão → Redpanda   | Produtor idempotente, `acks=all`, repetição automática                       |
| Redpanda → banco      | Offset confirmado só depois do commit                                        |
| Efeito único no banco | Chave primária com equipamento, `occurred_at` e `event_id`                   |
| Ordem                 | Por equipamento, pela chave de partição. A consulta ordena por `occurred_at` |

A entrega é **at-least-once**; o que é único é o efeito no banco. Tópicos podem
conter duplicatas, e um consumer novo precisa da própria idempotência.

Falhas temporárias do banco são repetidas indefinidamente, com backoff
exponencial e jitter. Isso para o consumo e aumenta o lag, sem descartar dados. Só
erros nos próprios valores (SQLSTATE 22 e 23) e registros fora do contrato vão
para a DLQ, para que um registro ruim não trave a partição.

## Backpressure

O EMQX mantém até 1.000 mensagens sem confirmação com a ingestão, e esse é o
limite do que ela guarda em memória. O restante espera na fila do broker, com
até 100.000 mensagens.

Essa fila vive na sessão, e o EMQX encerra sessões que passam de `force_shutdown`,
descartando tudo o que elas guardam. Com o limite padrão, uma rajada de cinco
simulações simultâneas perdeu mais da metade das mensagens já confirmadas ao
dispositivo. O limite de memória foi elevado para 1 GB, e a mesma rajada passou
inteira. A fila cheia, com 100.000 mensagens, ainda não foi testada.

## Recuperação do consumo

Quando o processador termina normalmente, as partições são liberadas na hora. Se
ele é morto, elas ficam presas até a sessão do grupo expirar, em 10 segundos.

## Relógios

Leituras até 5 minutos no futuro são aceitas, para tolerar pequenas diferenças de
relógio. Atrasadas são aceitas em qualquer ordem, até 5 anos: além disso é relógio
quebrado, e cada dia distinto criaria um chunk no banco.

## Limitações conhecidas

- **Reiniciar o EMQX perde o que está na memória dele**, inclusive mensagens já
  confirmadas ao dispositivo. O mesmo ocorre se a fila de 100.000 encher ou se a
  ingestão ficar mais de 2 horas fora.
- Os cadastros de equipamentos vivem no container do EMQX e no arquivo local;
  recriar o container exige cadastrar de novo.
- Não há limite de publicação por equipamento.
- MQTT, Kafka e PostgreSQL sem TLS. As portas ficam restritas a `127.0.0.1`.
- Redpanda com um nó e replicação 1: não tolera a perda do disco.
- Uma única instância de ingestão. O processador escala até o número de partições.
- Mesmo `event_id` com outro `occurred_at` conta como leitura diferente, porque a
  hypertable exige a coluna de tempo na chave.
- Sem tracing, Prometheus ou Grafana; os serviços já expõem `/metrics`.
- Medido só até 1.000 mensagens/s, em execuções curtas; veja os
  [resultados](../benchmarks/2026-12-26-ingestion.md). As metas do planejamento
  continuam sem validação.
