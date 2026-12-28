# CONTRIBUIÇÃO - ᴘᴛ

[Read in English](CONTRIBUTING.md)

Obrigado pelo interesse no ATON. Este guia mostra como preparar o ambiente, o que seguir ao mudar o projeto e o que conferir antes de abrir um pull request. Issues e pull requests podem ser em português ou inglês.

O ATON funciona com dados simulados. **Por enquanto, não o use para controlar equipamentos reais.**

## Antes de começar

- **Bug:** abra uma [issue](https://github.com/caiothedev/aton/issues) com os passos para reproduzir, o que você esperava, o que aconteceu e os logs relevantes.
- **Correção pequena:** abra direto um pull request.
- **Funcionalidade nova ou mudança na arquitetura, nos contratos ou no banco:** abra uma issue primeiro, para combinarmos o caminho antes de você escrever o código.
- **Falha de segurança:** não publique os detalhes em uma issue. Abra uma apenas pedindo um contato privado.

Nunca inclua senhas, tokens ou o conteúdo do `.env` e do `.devices.json` em issues, logs ou capturas de tela.

Leia o [planejamento](docs/PLANEJAMENTO.md) antes de mudar o sistema e o [guia de design](DESIGN.pt-br.md) antes de mudar a interface.

## Preparando o ambiente

Você precisa do Docker com Compose e do Node.js 24. Go e uv são opcionais: sem eles, os comandos usam containers. Se você não tem acesso de escrita, faça um fork do repositório e clone o seu fork.

```sh
npm install
npm run setup     # cria o .env com senhas aleatórias
npm run dev:up    # sobe tudo e espera os health checks
npm run simulate  # publica 24 horas de telemetria
```

Abra `http://127.0.0.1:3000` e entre com `ana@example.com` e a `DEMO_PASSWORD` do seu `.env`.

Para trabalhar no dashboard com recarga automática, pare antes o container dele, porque os dois usam a mesma porta:

```sh
docker compose stop web
npm run web:dev
```

O [README](README.pt-br.md) traz os outros comandos, as opções do simulador e os requisitos do mobile e do desktop.

## Onde fica cada coisa

| Caminho                     | Conteúdo                                                           |
| --------------------------- | ------------------------------------------------------------------ |
| `apps/api`                  | API, em TypeScript com Fastify                                     |
| `apps/web`                  | Dashboard, em Next.js                                              |
| `apps/mobile`               | Aplicativo mobile, em React Native com Expo                        |
| `apps/desktop`              | Aplicativo desktop, em Rust com Tauri; não é um workspace do npm   |
| `apps-simulation/simulator` | Simulador de equipamentos, em Python                               |
| `services`                  | Ingestão, processador, alertas, outbox e reenvio da DLQ, em Go     |
| `packages/contracts`        | Schemas dos eventos e exemplos de compatibilidade                  |
| `infrastructure`            | Migrações do banco, MQTT, streaming e contas de demonstração       |
| `tests`                     | Testes de integração, ponta a ponta, desempenho e hooks do projeto |
| `docs`                      | Arquitetura, decisões, domínio e operação                          |

## Convenções

- Aspas duplas sempre que a linguagem permitir. TypeScript sem ponto e vírgula.
- Indentação de 4 espaços; 2 em JSON e YAML; tab em Go (`gofmt`).
- Código, eventos e rotas em inglês. Interface e documentação em português.
- Unidade no nome do campo: `power_kw`, `energy_total_kwh`, `soc_percent`.
- Potência de bateria: positiva carregando, negativa descarregando.
- Fixe a versão exata das dependências e versione os lockfiles atualizados.
- Segredos só no `.env` e no `.devices.json`, que nunca são versionados.

`npm run format` formata TypeScript, JavaScript, JSON, YAML e Markdown.

### Telemetria, contratos e banco

- Confirme a origem (PUBACK, offset) somente depois de gravar no destino.
- Todo consumer é idempotente. Falha temporária é repetida; só dado irrecuperável vai para a DLQ.
- Mudança em `packages/contracts` que quebre um exemplo de `examples/valid` exige uma nova versão do schema. Veja os [contratos de eventos](docs/architecture/EVENT_CONTRACTS.md).
- Nunca edite uma migração aplicada. Crie outra em `infrastructure/databases/migrations`, com os arquivos `.up.sql` e `.down.sql`.

### Decisões de arquitetura

Registre uma decisão difícil de reverter, como uma tecnologia nova ou uma mudança nas garantias, em um ADR em [`docs/decisions`](docs/decisions/). Use o próximo número livre e as mesmas seções dos existentes: contexto, decisão, alternativas, consequências e riscos.

### Agentes de IA

Você pode usar agentes de IA. Eles devem seguir o [AGENTS.pt-br.md](AGENTS.pt-br.md), e você é responsável por revisar e entender tudo o que enviar.

## Testes

Crie ou atualize testes quando mudar um comportamento; ao corrigir um bug, prefira um teste que falhe sem a correção. Depois, rode o que se aplica à sua mudança:

| Você mudou                                                 | Rode                       |
| ---------------------------------------------------------- | -------------------------- |
| Qualquer coisa                                             | `npm run check`            |
| Fluxo de telemetria, API, contratos, migrações ou serviços | `npm run test:integration` |
| Dashboard ou uma rota da API que ele usa                   | `npm run test:e2e`         |
| Mobile                                                     | `npm run mobile:bundle`    |
| Desktop                                                    | `npm run desktop:check`    |

Os testes de integração e de ponta a ponta precisam do Docker e rodam em uma pilha isolada própria. O CI roda todos esses comandos em cada pull request.

Não publique números de desempenho sem metodologia e medição. `npm run test:load` mede o pipeline, e a [medição existente](docs/benchmarks/2026-12-26-ingestion.md) mostra o nível de detalhe esperado.

## Pull requests

1. Crie um branch a partir de `main`.
2. Trate de um só assunto por pull request, sem refatoração ou formatação alheia a ele.
3. Escreva mensagens de commit curtas, que digam o que mudou. O histórico está em português, mas inglês também serve.
4. Atualize a documentação afetada pela mudança.
5. Abra o pull request para `main`, explicando o que mudou, por quê e como você testou. Vincule a issue, se houver, e inclua capturas de tela em mudanças na interface.

Se alguma verificação não pôde ser feita ou ainda falta algo, diga isso na descrição.

by caiothedev<br />
#contributing
