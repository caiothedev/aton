# AGENTES - ᴘᴛ

Este documento define as regras que agentes de IA devem seguir ao trabalhar neste repositório. O objetivo é manter consistência, qualidade, segurança e escalabilidade em toda a aplicação.

Leia [docs/PLANEJAMENTO.md](docs/PLANEJAMENTO.md) antes de mudar o sistema e
[DESIGN.pt-br.md](DESIGN.pt-br.md) antes de mudar a interface.

## Convenções

- Aspas duplas sempre que a linguagem permitir. TypeScript sem ponto e vírgula.
- Indentação de 4 espaços; 2 em JSON e YAML; tab em Go (`gofmt`).
- Código, eventos e rotas em inglês. Interface e documentação em português.
- Unidade no nome do campo: `power_kw`, `energy_total_kwh`, `soc_percent`.
- Potência de bateria: positiva carregando, negativa descarregando.
- Versões fixas e lockfiles atualizados. Segredos só no `.env` e no `.devices.json`; o hook `protect-secrets.sh` impede o agente de abri-los.

## Regras do fluxo de telemetria

- Confirme a origem (PUBACK, offset) somente depois de gravar no destino.
- Todo consumer é idempotente. Falha temporária é repetida; só dado irrecuperável vai para a DLQ.
- Mudança em `packages/contracts` que quebre um exemplo de `examples/valid` exige uma nova versão do schema.
- Migração aplicada não é editada; crie outra.

## Antes de concluir

Rode `npm run check` e, se mexeu no fluxo, `npm run test:integration`.
Não publique números de desempenho sem metodologia e medição.

by caiothedev<br />
#agents
