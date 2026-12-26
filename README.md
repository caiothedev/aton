# ATON

Plataforma distribuída de energia: recebe telemetria de instalações com geração
solar, bateria, consumo e rede, valida, processa e guarda o histórico. Os dados vêm de um
simulador; **não use este projeto para controlar equipamentos reais**.

O que existe hoje é o fluxo de telemetria, do dispositivo ao banco:

```mermaid
flowchart LR
    S["Simulador<br/>Python"] -->|MQTT| E[EMQX]
    E --> I["telemetry-ingestion<br/>Go"]
    I -->|telemetry.validated| R[Redpanda]
    I -.->|telemetry.rejected| R
    R --> P["telemetry-processor<br/>Go"]
    P --> T[(TimescaleDB)]
    P -.->|dead-letter.telemetry| R
```

## Início rápido

Requisitos: Docker com Compose e Node.js 24. Go e uv são opcionais: sem eles, os
comandos usam containers.

```sh
npm install
npm run setup     # cria o .env com senhas aleatórias
npm run dev:up    # sobe tudo e espera os health checks
npm run simulate  # publica 24 horas de telemetria
```

Consulte o resultado:

```sh
docker compose exec timescaledb psql -U aton -d aton -c "SELECT occurred_at, soc_percent, power_kw FROM battery_readings ORDER BY occurred_at DESC LIMIT 5"
```

`npm run dev:down` para tudo e mantém os dados.

### Simulador

A mesma configuração gera sempre as mesmas leituras e os mesmos `event_id`, então
repetir a simulação não duplica dados. Opções vão depois de `--`:

```sh
npm run simulate -- --scenario scenarios/grid-outage.json
npm run simulate -- --start now --speed 1
```

Há nove cenários, com clima, falhas de rede e de equipamentos; veja a
[documentação da simulação](docs/domain/SIMULATION.md). Mudar a seed gera outras
leituras para o mesmo período; use também outra `--organization` para não misturar
as séries. `--speed 1` roda em tempo real; `--speed 60` simula uma hora por minuto.

## Comandos

| Comando                    | O que faz                                             |
| -------------------------- | ----------------------------------------------------- |
| `npm run check`            | Formatação, lint, tipos e testes unitários            |
| `npm run test:integration` | Testa o fluxo real em uma pilha isolada, com falhas   |
| `npm run format`           | Formata TypeScript, JavaScript, JSON, YAML e Markdown |
| `npm run infra:up`         | Sobe só o TimescaleDB, o Redpanda e o EMQX            |
| `npm run devices`          | Cadastra, troca ou revoga credenciais de equipamentos |
| `npm run dlq:replay`       | Mostra a DLQ; com `-- -apply`, reenvia o que é válido |
| `npm run test:load`        | Mede o pipeline sob carga em uma pilha isolada        |

## Operação

| Endereço                 | Conteúdo                                            |
| ------------------------ | --------------------------------------------------- |
| `http://127.0.0.1:9101`  | Ingestão: `/healthz`, `/readyz` e `/metrics`        |
| `http://127.0.0.1:9102`  | Processador: `/healthz`, `/readyz` e `/metrics`     |
| `http://127.0.0.1:18083` | Painel do EMQX, usuário `admin` e a senha do `.env` |
| `127.0.0.1:55432`        | TimescaleDB, usuário `aton`                         |

Com `LOG_LEVEL=debug` no `.env`, cada evento aparece nos logs dos dois serviços
com `event_id` e `correlation_id`. O consumer lag:

```sh
docker compose exec redpanda rpk group describe telemetry-processor
```

## Documentação

- [Planejamento](docs/PLANEJAMENTO.md) e [design da interface](DESIGN.md)
- [Arquitetura, garantias e limitações](docs/architecture/SYSTEM_DESIGN.md)
- [Contratos de eventos](docs/architecture/EVENT_CONTRACTS.md)
- [Simulação: modelos, hipóteses e cenários](docs/domain/SIMULATION.md)
- [Operação](docs/operations/RUNBOOK.md)
- [Medição de carga](docs/benchmarks/2026-12-26-ingestion.md)
- [Decisões (ADRs)](docs/decisions/)

by caiothedev<br />
#aton #energy #developer
