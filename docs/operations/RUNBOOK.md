# Operação - ᴘᴛ

Comandos para o ambiente local. As métricas estão em `http://127.0.0.1:9101/metrics` (ingestão) e `:9102/metrics` (processador).

## Por onde começar

A página Saúde do sistema mostra quais serviços respondem. Procure primeiro o que está como "Não responde": os que respondem sem estar prontos costumam só esperar por ele. O motivo está nos logs, na mensagem `readiness check failed`:

```sh
docker compose ps
docker compose logs --tail 50 telemetry-processor
```

Se nem a página abre, veja [Login ou API indisponível](#login-ou-api-indisponível).

## Consumer lag alto

Sinal: `aton_processor_consumer_lag` cresce sem voltar.

1. Veja se há repetições: `aton_processor_retries_total` e os logs do processador.
    - `database_write`: o banco está fora ou lento. O processador continua sozinho quando ele volta; nada foi perdido.
    - `dead_letter`: o Redpanda não aceita escrita.
2. Sem repetições, a carga passou da capacidade. O consumo aceita até 6 processadores, o número de partições. Réplicas não publicam porta, mas o lag em `:9102` é o do grupo inteiro. Para acrescentar duas:

```sh
docker compose up -d --no-recreate --scale telemetry-processor-replica=2 telemetry-processor-replica
```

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

2. Corrija a causa. A mais provável é um tipo de evento novo publicado antes da atualização do processador.
3. Reenvie o que agora é válido:
    ```sh
    npm run dlq:replay -- -apply
    ```

Os registros ainda inválidos são contados e marcados como vistos. Para reexaminar tudo, acrescente `-from-start`. Repetir é seguro para o banco.

## Mensagens rejeitadas

Sinal: `aton_ingestion_messages_rejected_total`, com o motivo em `reason`. A causa está no equipamento ou no contrato. O conteúdo original fica por 7 dias:

```sh
docker compose exec redpanda rpk topic consume telemetry.rejected -o -5 -n 5
```

## Credencial de equipamento exposta

```sh
npm run devices rotate org_001/site_001/battery_001
npm run devices revoke org_001/site_001/battery_001
```

Os dois derrubam a conexão aberta. Um equipamento revogado volta com `rotate`. A senha antiga deixa de valer na hora.

Se o EMQX não confirmar a queda da conexão, a API responde `"disconnected": false` e o comando avisa; repita a operação. Quem mudou o quê fica em `/organizations/{id}/audit-events`.

## Equipamentos sem conseguir conectar

O EMQX confere as credenciais no banco. Com ele fora do ar, quem já está conectado continua, a ingestão também, mas novas conexões são recusadas até ele voltar. Depois disso, o EMQX ainda pode recusá-las por até uns 20 segundos.

## Organização sem proprietário

A migração cria uma organização sem membros para a telemetria anterior ao cadastro, e ninguém consegue assumi-la pela API. No ambiente local:

```sh
npm run organization:adopt org_001 ana
```

## Login ou API indisponível

- **`401 invalid_token`:** o token venceu ou foi assinado por uma chave que não existe mais em `auth.jwks`.
- **`503 identity_unavailable`:** a API não conseguiu consultar as contas no banco.
- **`503 unavailable`:** o banco não responde; a API se recupera sozinha.

O `request_id` da resposta localiza a requisição em `docker compose logs api`. Depois de 10 senhas erradas, a conta fica bloqueada até 15 minutos (`429 too_many_attempts`). A contagem fica na memória: reiniciar a API a apaga.

`AUTH_SECRET` cifra a chave que assina os tokens. Se ela mudar, ninguém recebe um token novo até a chave antiga ser apagada; a API cria outra no próximo acesso:

```sh
docker compose exec timescaledb psql -U aton -d aton -c "DELETE FROM auth.jwks"
docker compose up -d --force-recreate api
```

A senha das contas de demonstração é a `DEMO_PASSWORD`, aplicada a cada `npm run dev:up`.

## Tempo real atrasado

Se os dados chegam só a cada 10 segundos, a API perdeu a conexão que ouve o banco. Ela tenta de novo a cada segundo e registra `change feed interrupted` em `docker compose logs api`. O erro `429 too_many_streams` indica o limite de conexões; a métrica `aton_api_streams_open` mostra quantas há.

## Alertas ou eventos parados

Se o `alert-monitor` parar, nenhum alerta abre nem se resolve até ele voltar. Se for o `outbox-relay` ou o Redpanda, os alertas continuam, e os eventos esperam no banco. Os dois se recuperam sozinhos.

```sh
docker compose logs --tail 50 alert-monitor outbox-relay
docker compose exec timescaledb psql -U aton -d aton -c "SELECT count(*), min(created_at) FROM outbox"
```

As métricas `aton_alerts_last_scan_timestamp_seconds` e `aton_outbox_oldest_message_age_seconds` mostram o atraso de cada um, em `/metrics`:

```sh
docker compose exec alert-monitor wget -qO- http://127.0.0.1:8080/metrics
```

## Instalação sem plano de energia

A página Planos diz o que falta no cadastro ou nas leituras. Se ela não muda por mais de 5 minutos, ou se os planos têm mais de uma hora, o `energy-planner` parou ou está falhando naquela instalação:

```sh
docker compose logs --tail 50 energy-planner
docker compose exec timescaledb psql -U aton -d aton -c "SELECT * FROM planning_checks ORDER BY next_check_at"
```

A mensagem `planning failed` traz a instalação e o erro; as outras instalações continuam. Para refazer a análise de todas agora:

```sh
docker compose exec timescaledb psql -U aton -d aton -c "UPDATE planning_checks SET next_check_at = now()"
```

As métricas são `aton_planner_checks_total`, por resultado, `aton_planner_plan_duration_seconds` e `aton_planner_last_scan_timestamp_seconds`.

## Compressão, agregados ou retenção parados

Rodam como tarefas do próprio banco. Para ver a última execução de cada uma:

```sh
docker compose exec timescaledb psql -U aton -d aton -c "SELECT j.job_id, j.application_name, s.last_run_status, s.next_start FROM timescaledb_information.jobs j JOIN timescaledb_information.job_stats s USING (job_id) WHERE job_id >= 1000"
```

Para rodar uma agora, use `CALL run_job(<job_id>)`; o erro aparece na tela.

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
- **Recriado** (`dev:down` e `dev:up`): o mesmo.

Cadastros e credenciais ficam no banco, então nada precisa ser refeito.
