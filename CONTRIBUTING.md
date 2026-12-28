# CONTRIBUTING - ᴇɴ

[Leia em português](CONTRIBUTING.pt-br.md)

Thanks for your interest in ATON. This guide covers how to set up the project, what to follow when changing it, and what to check before opening a pull request. Most of the documentation is in Portuguese; issues and pull requests are welcome in Portuguese or English.

ATON runs on simulated data. **Do not use it to control real equipment for now.**

## Before you start

- **Bug:** open an [issue](https://github.com/caiothedev/aton/issues) with the steps to reproduce it, what you expected, what happened, and the relevant logs.
- **Small fix:** go straight to a pull request.
- **New feature, or a change to the architecture, contracts or database:** open an issue first, so we can agree on the approach before you write the code.
- **Security flaw:** do not post the details in a public issue. Open one that only asks for a private contact.

Never include passwords, tokens, or the contents of `.env` or `.devices.json` in issues, logs or screenshots.

Read the [planning document](docs/PLANEJAMENTO.md) before changing the system, and the [design guide](DESIGN.en.md) before changing the interface.

## Setting up

You need Docker with Compose and Node.js 24. Go and uv are optional: without them, the commands use containers. If you do not have write access, fork the repository and clone your fork.

```sh
npm install
npm run setup     # creates .env with random passwords
npm run dev:up    # starts everything and waits for the health checks
npm run simulate  # publishes 24 hours of telemetry
```

Open `http://127.0.0.1:3000` and sign in as `ana@example.com`, using the `DEMO_PASSWORD` from your `.env`.

To work on the dashboard with live reload, stop its container first, since both use the same port:

```sh
docker compose stop web
npm run web:dev
```

The [README](README.md) covers the other commands, the simulator options, and the mobile and desktop requirements.

## Where things are

| Path                        | Contents                                                       |
| --------------------------- | -------------------------------------------------------------- |
| `apps/api`                  | API, in TypeScript with Fastify                                |
| `apps/web`                  | Dashboard, in Next.js                                          |
| `apps/mobile`               | Mobile app, in React Native with Expo                          |
| `apps/desktop`              | Desktop app, in Rust with Tauri; not an npm workspace          |
| `apps-simulation/simulator` | Device simulator, in Python                                    |
| `services`                  | Ingestion, processor, alerts, outbox and DLQ replay, in Go     |
| `packages/contracts`        | Event schemas and their compatibility examples                 |
| `infrastructure`            | Database migrations, MQTT, streaming and demo accounts         |
| `tests`                     | Integration, end-to-end, performance and repository hook tests |
| `docs`                      | Architecture, decisions, domain and operations                 |

## Conventions

- Double quotes wherever the language allows. No semicolons in TypeScript.
- 4-space indentation; 2 in JSON and YAML; tabs in Go (`gofmt`).
- Code, events and routes in English. Interface and documentation in Portuguese.
- Units in field names: `power_kw`, `energy_total_kwh`, `soc_percent`.
- Battery power is positive when charging and negative when discharging.
- Pin exact dependency versions and commit the updated lockfiles.
- Secrets live only in `.env` and `.devices.json`, which are never committed.

`npm run format` formats TypeScript, JavaScript, JSON, YAML and Markdown.

### Telemetry, contracts and database

- Acknowledge the source (PUBACK, offset) only after writing to the destination.
- Every consumer is idempotent. Temporary failures are retried; only unrecoverable data goes to the DLQ.
- A change in `packages/contracts` that breaks an example in `examples/valid` requires a new schema version. See the [event contracts](docs/architecture/EVENT_CONTRACTS.md).
- Never edit an applied migration. Create a new one in `infrastructure/databases/migrations`, with its `.up.sql` and `.down.sql` files.

### Architecture decisions

Record a decision that is costly to reverse, such as a new technology or a change in guarantees, as an ADR in [`docs/decisions`](docs/decisions/). Use the next free number and the same sections as the existing ones: context, decision, alternatives, consequences and risks.

### AI agents

You may use AI agents. They must follow [AGENTS.en.md](AGENTS.en.md), and you are responsible for reviewing and understanding everything you submit.

## Tests

Add or update tests when you change behavior; for a bug fix, prefer a test that fails without it. Then run what applies to your change:

| You changed                                            | Run                        |
| ------------------------------------------------------ | -------------------------- |
| Anything                                               | `npm run check`            |
| Telemetry flow, API, contracts, migrations or services | `npm run test:integration` |
| Dashboard, or an API route it uses                     | `npm run test:e2e`         |
| Mobile                                                 | `npm run mobile:bundle`    |
| Desktop                                                | `npm run desktop:check`    |

The integration and end-to-end tests need Docker and run in their own isolated stack. CI runs all of these commands on every pull request.

Do not publish performance numbers without the methodology and the measurement. `npm run test:load` measures the pipeline, and the [existing benchmark](docs/benchmarks/2026-12-26-ingestion.md) shows the expected level of detail.

## Pull requests

1. Create a branch from `main`.
2. Keep each pull request to one subject, without unrelated refactoring or formatting.
3. Write short commit messages that say what changed. The history is in Portuguese, but English is fine.
4. Update the documentation affected by the change.
5. Open the pull request against `main`, explaining what changed, why, and how you tested it. Link the issue, if there is one, and add screenshots for interface changes.

If a check could not be run or something is still missing, say so in the description.

by caiothedev<br />
#contributing
