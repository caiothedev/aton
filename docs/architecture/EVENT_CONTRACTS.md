# Contratos de eventos - ᴘᴛ

Os schemas em [`packages/contracts/schemas`](../../packages/contracts/schemas) são a fonte de verdade. Go os embute no binário e os testes do simulador validam cada mensagem contra os mesmos arquivos.

| Contrato             | Onde                         |
| -------------------- | ---------------------------- |
| `device-message.v1`  | Dispositivo → MQTT           |
| `telemetry-event.v1` | Tópico `telemetry.validated` |
| `alert-event.v1`     | Tópico `alert.events`        |

Tipos de telemetria: `telemetry.battery.reading`, `telemetry.grid.reading`, `telemetry.load.reading` e `telemetry.solar.reading`.

## Eventos de alerta

`alert.opened`, `alert.acknowledged` e `alert.resolved`. Cada um traz o alerta como ficou depois da mudança, e o `correlation_id` é o ID do alerta. A chave é a do equipamento, então os eventos de um alerta chegam em ordem. Podem se repetir, com o mesmo `event_id`.

## Regras

- A identidade do equipamento vem do tópico MQTT. No corpo, ela é recusada.
- `event_id` identifica a medição, não o envio: um reenvio mantém o valor.
- `correlation_id` agrupa eventos relacionados, como uma simulação. Sem ele, a ingestão usa o `event_id`.
- Toda grandeza traz a unidade no nome. Horários internos são UTC.
- `power_kw` e `current_a` da bateria são positivos carregando; `power_kw` da rede é positivo importando. Geração e consumo nunca são negativos.

## Evolução

Os exemplos em `packages/contracts/examples` são a suíte de compatibilidade: todos os de `valid` devem continuar válidos e os de `invalid`, inválidos.

Como campos desconhecidos são recusados, até um campo opcional novo exige atualizar os consumidores antes dos produtores. O mesmo vale para um tipo de evento novo: processador e migração primeiro, dispositivos depois. Remover um campo, torná-lo obrigatório, mudar unidade, sinal ou faixa exige uma nova versão.

## Tópicos auxiliares

**`telemetry.rejected`** (ingestão): `rejected_at`, `reason`, `detail`, `topic` e `payload_base64` com o conteúdo original. Motivos: `invalid_topic`, `contract_violation`, `occurred_at_in_future`, `occurred_at_too_old`.

**`dead-letter.telemetry`** (processador): registro original intacto, com os headers `error`, `original_topic`, `original_partition` e `original_offset`.
