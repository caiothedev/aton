# ADR-003: Redpanda como log de eventos

**Estado:** aceita em 2026-12-26

## Contexto

O fluxo precisa de retenção, replay, ordem por equipamento e consumers independentes.

## Decisão

Redpanda, pela API do Kafka. Chave `organization/site/asset`. Localmente: 6 partições em `telemetry.validated`, 1 em `telemetry.rejected` e na DLQ, replicação 1, retenção de 7 dias (30 na DLQ). `alert.events` tem 3 partições e 30 dias. Criação automática de tópicos desligada.

## Alternativas

- **Apache Kafka:** equivalente para este uso, mais pesado no ambiente local.
- **Fila tradicional (RabbitMQ):** sem replay natural.
- **Só o EMQX:** não oferece consumer groups com offset e retenção longa.

## Consequências

Até 6 processadores em paralelo. O cliente é compatível com Kafka, o que mantém a troca possível.

## Riscos

Aumentar partições muda a partição de cada chave e quebra a ordem durante a transição. Um equipamento muito ativo concentra carga em uma partição. O número 6 não foi dimensionado; rever com o teste de carga.
