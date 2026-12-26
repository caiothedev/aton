# ADR-007: Go na ingestão e no processamento

**Estado:** aceita em 2026-12-26

## Contexto

Os dois serviços são de I/O concorrente, com memória limitada e desligamento correto.

## Decisão

Go, em um único módulo com um binário por serviço. Clientes: paho.mqtt.golang (confirmação manual), franz-go e pgx. Contratos em JSON Schema, validados na entrada e de novo no processador.

## Alternativas

- **Node.js:** mesma linguagem da API, mas validação de JSON em alto volume disputa a thread principal.
- **Rust:** desempenho semelhante ou melhor, com custo maior de desenvolvimento.
- **Protobuf ou Avro:** menores e mais rápidos, porém exigem geração de código e registro de schemas. JSON é inspecionável, e a troca é possível por versão.

## Consequências

Três linguagens no repositório (Go, Python e TypeScript), cada uma com um papel definido.

## Riscos

Validar JSON Schema duas vezes custa CPU. Medir na Fase 8 antes de otimizar.
