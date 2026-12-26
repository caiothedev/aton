# ADR-005: Processamento idempotente

**Estado:** aceita em 2026-12-26

## Contexto

A entrega é at-least-once em todos os trechos: reinícios e reenvios produzem duplicatas.

## Decisão

Deduplicar no banco, com `ON CONFLICT DO NOTHING` sobre `(organization_id, site_id, asset_id, occurred_at, event_id)`, e confirmar offsets só depois do commit. A organização na chave impede que um tenant bloqueie eventos de outro. Um índice só serve à deduplicação e às consultas.

## Alternativas

- **Tabela de eventos processados:** deduplica só por `event_id`, mas dobra as escritas e precisa de limpeza.
- **Transações do Kafka:** não abrangem o PostgreSQL.
- **Cache de IDs recentes:** falha no reinício e tem janela limitada.

## Consequências

Sem janela: um replay de qualquer idade é seguro enquanto a leitura existir no banco.

## Riscos

O mesmo `event_id` com outro `occurred_at` não é detectado. Projeções futuras, como saldo acumulado, precisarão da própria proteção na mesma transação.
