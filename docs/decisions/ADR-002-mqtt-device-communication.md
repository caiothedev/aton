# ADR-002: MQTT para comunicação com dispositivos

**Estado:** aceita em 2026-12-26

## Contexto

Dispositivos de energia têm conexão instável e pouca capacidade. MQTT é o protocolo comum no setor.

## Decisão

EMQX com QoS 1. O broker aceita MQTT 3.1.1 e 5: a ingestão usa 3.1.1, por causa do cliente Go, e o simulador usa 5, que informa ao equipamento quando uma publicação é recusada. Tópico `aton/v1/{organization}/{site}/{asset}/telemetry`, de onde sai a identidade do equipamento, para que a ACL do broker valha também para os dados. Autenticação por senha e ACL que nega por padrão.

## Alternativas

- **HTTP:** cada leitura pagaria o custo da requisição, e não há sessão para reentrega.
- **Mosquitto:** mais leve, mas com menos recursos de autenticação, métricas e cluster.
- **QoS 2:** mais trocas por mensagem para evitar duplicatas que o banco já absorve.

## Consequências

A sessão persistente guarda mensagens enquanto a ingestão reinicia. O EMQX 6 usa a licença BSL 1.1, que deve ser revista antes de operar em cluster.

## Riscos

A sessão fica na memória do broker: reiniciá-lo perde o que estava em trânsito. Avaliar sessões duráveis na Fase 7.
