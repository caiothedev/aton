# Operação

Comandos para o ambiente local. As métricas estão em
`http://127.0.0.1:9101/metrics` (ingestão) e `:9102/metrics` (processador).

## Consumer lag alto

Sinal: `aton_processor_consumer_lag` cresce sem voltar.

1. Veja se há repetições: `aton_processor_retries_total` e os logs do processador.
    - `database_write`: o banco está fora ou lento. O processador continua sozinho
      quando ele volta; nada foi perdido.
    - `dead_letter`: o Redpanda não aceita escrita.
2. Sem repetições, a carga passou da capacidade. O consumo aceita até 6
   processadores, o número de partições.

```sh
docker compose logs --tail 50 telemetry-processor
docker compose exec redpanda rpk group describe telemetry-processor
```

## DLQ crescendo

Sinal: `aton_processor_events_dead_letter_total` aumenta.

1. Veja os registros e o motivo, sem alterar nada:

    ```sh
    npm run dlq:replay
    ```

2. Corrija a causa. A mais provável é um tipo de evento novo publicado antes da
   atualização do processador.
3. Reenvie o que agora é válido:

    ```sh
    npm run dlq:replay -- -apply
    ```

Os registros ainda inválidos são contados e marcados como vistos. Para
reexaminar tudo, acrescente `-from-start`. Repetir é seguro para o banco.

## Mensagens rejeitadas

Sinal: `aton_ingestion_messages_rejected_total`, com o motivo em `reason`. A causa
está no equipamento ou no contrato. O conteúdo original fica por 7 dias:

```sh
docker compose exec redpanda rpk topic consume telemetry.rejected -o -5 -n 5
```

## Credencial de equipamento exposta

```sh
npm run devices rotate org_001/site_001/battery_001
npm run devices revoke org_001/site_001/battery_001
```

Os dois derrubam a conexão aberta. Um equipamento revogado volta com `rotate`.

## Reprocessar o histórico

Os eventos validados ficam 7 dias no Redpanda. Para reaplicá-los:

```sh
docker compose stop telemetry-processor
docker compose exec redpanda rpk group seek telemetry-processor --to start --topics telemetry.validated
docker compose start telemetry-processor
```

O banco ignora o que já tem.

## EMQX reiniciado ou recriado

- **Reiniciado:** perde as mensagens que ainda não tinha entregado à ingestão.
- **Recriado** (`dev:down` e `dev:up`): perde também os cadastros. `npm run simulate` refaz os do cenário com as mesmas senhas; para outros, use
  `npm run devices add <org/site/asset>`.
