# AGENTS - ᴇɴ

This document defines the rules AI agents must follow when working in this repository. The goal is to keep the whole application consistent, high-quality, secure and scalable.

Read [docs/PLANEJAMENTO.md](docs/PLANEJAMENTO.md) before changing the system and
[DESIGN.en.md](DESIGN.en.md) before changing the interface.

## Conventions

- Double quotes wherever the language allows. No semicolons in TypeScript.
- 4-space indentation; 2 in JSON and YAML; tabs in Go (`gofmt`).
- Code, events and routes in English. Interface and documentation in Portuguese.
- Units in field names: `power_kw`, `energy_total_kwh`, `soc_percent`.
- Battery power: positive when charging, negative when discharging.
- Pinned versions and up-to-date lockfiles. Secrets only in `.env` and `.devices.json`; the `protect-secrets.sh` hook prevents the agent from opening them.

## Telemetry flow rules

- Acknowledge the source (PUBACK, offset) only after writing to the destination.
- Every consumer is idempotent. Temporary failures are retried; only unrecoverable data goes to the DLQ.
- A change in `packages/contracts` that breaks an example in `examples/valid` requires a new schema version.
- Never edit an applied migration; create a new one.

## Before finishing

Run `npm run check` and, if you changed the flow, `npm run test:integration`.
Do not publish performance numbers without methodology and measurement.

by caiothedev<br />
#agents
