# ADR-001: Arquitetura orientada a eventos

**Estado:** aceita em 2026-12-26

## Contexto

Dispositivos publicam sem parar, e quem consome (banco, alertas, previsão) tem ritmos e falhas próprios. A gravação não pode depender de todos estarem disponíveis.

## Decisão

Ingestão e processamento são processos separados, ligados por um log durável. A ingestão só valida, normaliza e publica; efeitos ficam nos consumers. Não há tópico `telemetry.raw`: hoje ninguém o consumiria, e `telemetry.rejected` já preserva o original do que foi recusado.

## Alternativas

- **Gravar no banco direto da ingestão:** mais simples, mas o banco fora do ar interromperia a recepção, e não haveria replay.
- **Um processo só, com fila em memória:** perde dados ao reiniciar.

## Consequências

Uma parada do banco vira lag, não perda. Em troca, a leitura é eventualmente consistente e há mais peças para operar.

## Riscos

Consumers novos podem esquecer a idempotência. A regra está no AGENTS.md.
