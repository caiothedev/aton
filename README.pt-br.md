# ATON - ᴘᴛ

<p align="center">
    <a href="https://caiothedev/works/aton">
        <img src="./docs/assets/readme-cover.jpg" width="1500" alt="Aton cover" />
    </a>
</p>

Plataforma distribuída de energia: recebe telemetria de instalações com geração solar, bateria, consumo e rede, valida, processa e guarda o histórico. Os dados vêm de um simulador; **por enquanto, não use este projeto para controlar equipamentos reais,** espere a versão de estável (produção) e a documentação de segurança.

O que existe hoje é o fluxo de telemetria, do dispositivo ao banco, a API, com cadastros, tarifas, consulta da telemetria, alertas e tempo real, e o dashboard, com a visão geral, as páginas de energia, os alertas, os planos de energia, a saúde do sistema e a administração:

```mermaid
flowchart LR
    S["Simulador<br/>Python"] -->|MQTT| E[EMQX]
    E --> I["telemetry-ingestion<br/>Go"]
    I -->|telemetry.validated| R[Redpanda]
    I -.->|telemetry.rejected| R
    R --> P["telemetry-processor<br/>Go"]
    P --> T[(TimescaleDB)]
    P -.->|dead-letter.telemetry| R
    W["web<br/>Next.js"] --> A["api<br/>TypeScript"]
    A --> T
    E -.->|credenciais| T
    T <--> M["alert-monitor<br/>Go"]
    T <--> L["energy-planner<br/>Python"]
    T --> O["outbox-relay<br/>Go"]
    O -->|alert.events| R
```

## Início rápido

Requisitos: Docker com Compose e Node.js 24. Go e uv são opcionais: sem eles, os comandos usam containers.

```sh
npm install
npm run setup     # cria o .env com senhas aleatórias
npm run dev:up    # sobe tudo e espera os health checks
npm run simulate  # publica 24 horas de telemetria
```

Abra o dashboard em `http://localhost:3000` e entre com `ana@example.com`. A senha é a `DEMO_PASSWORD` que o setup gerou. A simulação cobre o primeiro dia do mês anterior, então os equipamentos aparecem como atrasados; com `npm run simulate -- --live`, ficam atuais.

Trocar ou revogar no dashboard a credencial de um equipamento simulado deixa a cópia local desatualizada, e o simulador para de conectar. Para voltar, emita outra com `npm run devices rotate org_001/site_sunny_day/battery_001`.

`npm run dev:down` para tudo e mantém os dados. Depois de atualizar o repositório, rode `npm install` e `npm run setup` de novo: ele só acrescenta as senhas e portas que faltarem.

Os e-mails de confirmação, senha e convite só saem com uma chave da [Resend](https://resend.com) no `.env`. Sem ela, o texto deles, com o link, aparece no log da API: `docker compose logs api`.

### API

Há três usuários de demonstração, `ana`, `bruno` e `carla`. O token vale 5 minutos:

```sh
TOKEN=$(npm run --silent token ana)
curl -H "authorization: Bearer $TOKEN" http://127.0.0.1:8000/api/v1/me
```

No PowerShell:

```powershell
$token = npm run --silent token ana
Invoke-RestMethod http://127.0.0.1:8000/api/v1/me -Headers @{ authorization = "Bearer $token" }
```

As rotas estão em `http://127.0.0.1:8000/api/v1/openapi.json`. `npm run simulate` e `npm run devices` usam a API em nome de `ana`: criam a organização, a instalação e os equipamentos que faltarem.

Com uma simulação `--live` rodando em outro terminal, acompanhe a instalação em tempo real:

```sh
curl -N -H "authorization: Bearer $TOKEN" http://127.0.0.1:8000/api/v1/organizations/org_001/sites/site_sunny_day/stream
```

Se você já tinha simulado antes desta versão, assuma a organização dos dados antigos:

```sh
npm run organization:adopt org_001 ana
```

### Planos de energia

A cada hora, o `energy-planner` prevê a geração e o consumo e propõe como usar a bateria nas próximas 24 horas ao menor custo. A página Planos mostra o motivo de cada etapa e a comparação com o autoconsumo. **São recomendações simuladas: aprovar não envia comando nenhum.**

O simulador não cadastra tarifa nem limites. Para ver um plano:

1. Deixe `npm run simulate -- --live --history-hours 200` rodando. Com 8 dias de leituras, a previsão mede o próprio erro.
2. Em Equipamentos, informe os limites da bateria (10 kWh, SOC de 10% a 95%, 3 kW de carga e de descarga) e da conexão à rede (10 kW de importação, 5 kW de exportação).
3. Em Organização, abra a instalação e cadastre uma tarifa.

O plano aparece em até 5 minutos. Se faltar algo, a página diz o quê.

### Simulador

A mesma configuração gera sempre as mesmas leituras e os mesmos `event_id`, então repetir a simulação no mesmo mês não duplica dados. Opções vão depois de `--`:

```sh
npm run simulate -- --scenario scenarios/grid-outage.json
npm run simulate -- --live
```

Há nove cenários, com clima, falhas de rede e de equipamentos; veja a [documentação da simulação](docs/domain/SIMULATION.md). Mudar a seed gera outras leituras para o mesmo período; use também outra `--organization` para não misturar as séries. `--speed 60` simula uma hora por minuto.

Com `--live`, a instalação fica ativa: o simulador envia as últimas 24 horas e segue o relógio até `Ctrl+C`. Rodar de novo continua a mesma série, sem zerar contadores nem duplicar leituras.

### Mobile e desktop

Os dois aplicativos são só a base: abrem uma tela provisória. O mobile (React Native com Expo) já consulta a API; o desktop (Tauri, em Rust) ainda não.

O mobile precisa do [Expo Go](https://expo.dev/go) no aparelho ou de um emulador Android. Com o `dev:up` no ar:

```sh
npm run mobile:dev    # "a" abre no emulador Android; "i", no simulador do iOS
```

A API escuta só neste computador. O emulador a alcança sozinho; em um Android por USB, rode `adb reverse tcp:8000 tcp:8000` e defina `EXPO_PUBLIC_API_URL=http://127.0.0.1:8000`.

O desktop fica fora do npm e precisa do [rustup](https://rustup.rs), que instala a versão do Rust fixada em `apps/desktop`, e dos [requisitos do Tauri](https://v2.tauri.app/start/prerequisites/). No Windows, são as Ferramentas de Build do Visual Studio, com C++.

```sh
npm run desktop:dev
```

## Comandos

| Comando                    | O que faz                                             |
| -------------------------- | ----------------------------------------------------- |
| `npm run check`            | Formatação, lint, tipos e testes unitários            |
| `npm run test:integration` | Testa o fluxo real em uma pilha isolada, com falhas   |
| `npm run test:e2e`         | Testa o dashboard no navegador, em uma pilha isolada  |
| `npm run web:dev`          | Roda o dashboard fora do Docker, com recarga          |
| `npm run mobile:dev`       | Abre o aplicativo mobile, com recarga                 |
| `npm run mobile:bundle`    | Gera os pacotes do mobile, para conferir se compilam  |
| `npm run desktop:dev`      | Compila e abre o aplicativo desktop                   |
| `npm run desktop:check`    | Formatação e lint do Rust, fora do `npm run check`    |
| `npm run format`           | Formata TypeScript, JavaScript, JSON, YAML e Markdown |
| `npm run infra:up`         | Sobe só o TimescaleDB, o Redpanda e o EMQX            |
| `npm run devices`          | Cadastra, troca ou revoga credenciais de equipamentos |
| `npm run token`            | Mostra um token de demonstração para testar a API     |
| `npm run dlq:replay`       | Mostra a DLQ; com `-- -apply`, reenvia o que é válido |
| `npm run backup`           | Grava um backup do banco em `backups/`                |
| `npm run restore`          | Restaura um backup; veja o runbook                    |
| `npm run test:load`        | Mede o pipeline sob carga em uma pilha isolada        |

## Operação

| Endereço                  | Conteúdo                                            |
| ------------------------- | --------------------------------------------------- |
| `http://localhost:3000`   | Dashboard                                           |
| `http://127.0.0.1:9101`   | Ingestão: `/healthz`, `/readyz` e `/metrics`        |
| `http://127.0.0.1:9102`   | Processador: `/healthz`, `/readyz` e `/metrics`     |
| `http://127.0.0.1:9103`   | API: `/healthz`, `/readyz` e `/metrics`             |
| `http://127.0.0.1:8000`   | API, em `/api/v1`, e login, em `/api/auth`          |
| `https://127.0.0.1:18083` | Painel do EMQX, usuário `admin` e a senha do `.env` |
| `127.0.0.1:55432`         | TimescaleDB, usuário `aton`, só com TLS             |

As métricas pedem a `METRICS_PASSWORD` do `.env` como token. MQTT, Redpanda, TimescaleDB e o painel do EMQX só aceitam TLS, com uma autoridade local; por isso o navegador avisa ao abrir o painel.

Com `LOG_LEVEL=debug` no `.env`, cada evento aparece nos logs dos dois serviços com `event_id` e `correlation_id`. O consumer lag:

```sh
docker compose exec redpanda rpk group describe telemetry-processor
```

## Documentação

- [Planejamento](docs/PLANEJAMENTO.md) e [design da interface](DESIGN.pt-br.md)
- [Arquitetura, garantias e limitações](docs/architecture/SYSTEM_DESIGN.md)
- [Contratos de eventos](docs/architecture/EVENT_CONTRACTS.md)
- [Simulação: modelos, hipóteses e cenários](docs/domain/SIMULATION.md)
- [Operação: falhas, e-mails, certificados, backup e segredos](docs/operations/RUNBOOK.md)
- [Modelo de ameaças](docs/architecture/THREAT_MODEL.md) e [como relatar uma falha de segurança](SECURITY.md)
- [Decisões (ADRs)](docs/decisions/)

by caiothedev<br />
#aton #energy #developer
