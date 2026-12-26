# Ingestão sob carga moderada (2026-12-26)

**Resultado:** com 500 equipamentos e até 1.000 mensagens por segundo, todas as
mensagens foram gravadas, sem erro nem duplicata, e o consumer lag não passou de 16. O teste **não chegou ao limite** do sistema e não valida a meta de 10.000
eventos/s nem a de 10.000 dispositivos.

| Taxa (msg/s) | Publicadas | Gravadas | PUBACK p50 / p95 / p99 | Ingestão → banco p50 / p95 / p99 | Lag máximo |
| -----------: | ---------: | -------: | ---------------------: | -------------------------------: | ---------: |
|          200 |      3.999 |    3.999 |    2,2 / 8,6 / 14,4 ms |               6,4 / 7,3 / 8,0 ms |          4 |
|          500 |      9.999 |    9.999 |    2,5 / 6,6 / 12,3 ms |               6,4 / 7,6 / 8,8 ms |         13 |
|        1.000 |     19.984 |   19.984 |    2,8 / 8,0 / 15,4 ms |              6,8 / 9,6 / 19,4 ms |         16 |

Rejeições, duplicatas, DLQ, repetições e falhas de publicação: zero em todos.

**Latência de ingestão** (do recebimento ao ack do Redpanda): p99 de no máximo
8 ms nos três degraus. O histograma tem um único bucket entre 4 e 8 ms, então não
dá para distinguir os percentis dentro dessa faixa. Boa parte desse tempo é a
espera de 5 ms do produtor para formar lotes.

## Uso de recursos a 1.000 msg/s

Uma única amostra, no meio do degrau. 100% equivale a uma thread.

| Serviço             |  CPU | Memória |
| ------------------- | ---: | ------: |
| EMQX                | 119% |  405 MB |
| telemetry-ingestion |  35% |    9 MB |
| TimescaleDB         |  32% |  110 MB |
| telemetry-processor |  25% |    9 MB |
| Redpanda            |  17% |  211 MB |

## Metodologia

- `npm run test:load`, em pilha isolada, com `LOG_LEVEL=info`.
- Cada equipamento tem a própria conexão MQTT 5 e credencial, QoS 1.
- 20 segundos por degrau, após 3 segundos de aquecimento descartados.
- Payload médio de 366 bytes, sempre leituras de bateria.
- **PUBACK:** medido no gerador, inclui a rede do Docker Desktop.
- **Ingestão → banco:** de `ingested_at` ao início da transação de gravação. Não
  inclui o commit.
- **Lag:** amostrado a cada segundo, de uma métrica atualizada a cada 2 segundos.

Ambiente: Intel Core i7-13620H, 16 threads, 16 GB de RAM, Windows 11 Pro; Docker
29.1.3 com 16 CPUs e 7,6 GB. EMQX 6.3.4, Redpanda 26.3.2 (1 núcleo, 1 GB),
TimescaleDB 2.32.3 no PostgreSQL 17, uma instância de cada serviço.

## Limitações

- Uma única execução, em um notebook com outros programas abertos e com o gerador
  disputando a mesma CPU.
- Degraus curtos não mostram efeitos de longa duração, como compactação e
  crescimento de índices.
- A latência da medição no equipamento até o banco não foi medida, porque
  compararia dois relógios.
