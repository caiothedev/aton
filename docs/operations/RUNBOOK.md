# Operação - ᴘᴛ

Comandos para o ambiente local. As métricas estão em `http://127.0.0.1:9101/metrics` (ingestão), `:9102/metrics` (processador) e `:9103/metrics` (API), e pedem a `METRICS_PASSWORD` do `.env`:

```sh
curl -H "authorization: Bearer <METRICS_PASSWORD>" http://127.0.0.1:9102/metrics
```

## Atualizar de uma versão sem TLS

`npm run setup` acrescenta ao `.env` os segredos novos, e `npm run dev:up` cria os certificados e aplica a migração. Os dados continuam. O `MQTT_PORT=1883` de um `.env` antigo segue valendo, mas a porta agora só aceita TLS. Todos precisam entrar de novo.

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

Sinal: `aton_ingestion_messages_rejected_total`, com o motivo em `reason`. O processador também recusa a leitura de um tipo diferente do cadastrado (`type_mismatch`, em `aton_processor_events_type_mismatch_total`): cadastre o equipamento com o tipo certo. Nos outros casos, a causa está no equipamento ou no contrato. O conteúdo original fica por 7 dias:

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

O `request_id` da resposta localiza a requisição em `docker compose logs api`. Depois de 10 senhas erradas, a conta fica bloqueada por até 15 minutos naquele endereço (`429 too_many_attempts`). As contagens ficam no banco; para apagar todas:

```sh
docker compose exec timescaledb psql -U aton -d aton -c "TRUNCATE auth.rate_limits"
```

`AUTH_SECRET` cifra a chave que assina os tokens. Se ela mudar, ninguém recebe um token novo até a chave antiga ser apagada; a API cria outra no próximo acesso:

```sh
docker compose exec timescaledb psql -U aton -d aton -c "DELETE FROM auth.jwks"
docker compose up -d --force-recreate api
```

A senha das contas de demonstração é a `DEMO_PASSWORD`, aplicada a cada `npm run dev:up`.

## Senha do banco recusada

O Postgres só usa `POSTGRES_ADMIN_PASSWORD` ao criar o volume. Se o `.env` for refeito e o volume continuar, `database-roles` e `migrate` falham com `password authentication failed`. Para manter os dados, troque a senha por dentro do container, que não pede a antiga:

```sh
docker compose up -d --wait timescaledb
docker compose exec timescaledb sh -c 'echo ALTER ROLE aton PASSWORD \$q\$$POSTGRES_PASSWORD\$q\$ | psql -U aton -d aton'
docker compose exec timescaledb psql -U aton -d aton -c "DELETE FROM auth.jwks"
npm run dev:up
```

As senhas dos outros papéis são reaplicadas a cada `npm run dev:up`. O `DELETE` é necessário porque `AUTH_SECRET` também mudou.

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
docker compose exec alert-monitor sh -c 'wget -qO- --header "Authorization: Bearer $METRICS_PASSWORD" http://127.0.0.1:8080/metrics'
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

## E-mails

Sem `RESEND_API_KEY`, nenhum e-mail sai: o texto, com o link, aparece no log da API.

```sh
docker compose logs --no-log-prefix api | grep "only logged"
```

Para enviar de verdade:

1. Na Resend, verifique o seu domínio e crie uma chave só com permissão de envio.
2. No `.env`, preencha `RESEND_API_KEY` e `EMAIL_FROM`, como `Aton <aton@seudominio.com>`.
3. Rode `npm run dev:up`.

Se alguém não recebe, procure `email not delivered` nos logs da API: a mensagem traz a resposta da Resend. `403` costuma ser domínio não verificado, e `401`, chave errada. Sem essa mensagem, o e-mail foi aceito; veja o painel da Resend.

## Certificados

O container `certificates` os cria e renova a cada `npm run dev:up`, quando faltam menos de 60 dias. Ao renovar, ele avisa no log, e o serviço só usa o novo depois de reiniciar:

```sh
docker compose logs certificates
docker compose restart
```

Para conferir a validade de um deles:

```sh
docker compose exec redpanda openssl x509 -in /tls/server.crt -noout -enddate
```

Um cliente fora do Compose precisa da autoridade local. Ela é pública e muda se o volume `authority` for apagado:

```sh
docker compose cp emqx:/tls/ca.crt ca.crt
```

O painel do EMQX, em `https://127.0.0.1:18083`, usa essa autoridade, por isso o navegador avisa que não a conhece.

### Dashboard em HTTPS

Descomente no `.env` as linhas `COMPOSE_PROFILES`, `WEB_URL` e `TRUST_PROXY`, rode `npm run dev:up` e abra `https://localhost:3443`. `http://localhost:3000` deixa de aceitar logins, porque a origem é outra.

Em um domínio público, troque no `Caddyfile` o endereço e a linha `tls` por um certificado reconhecido, que o próprio Caddy emite. **Só use `TRUST_PROXY=true` se todo acesso passar pelo proxy**: sem ele, qualquer pessoa inventaria o próprio endereço.

## Backup

```sh
npm run backup
```

O arquivo vai para `BACKUP_DIR`, que é `backups/`. Para um por dia, com os últimos 7 dias guardados, use `COMPOSE_PROFILES=backup` no `.env`. O container fica `unhealthy` se o último tiver mais de 26 horas.

- **Copie os arquivos para fora do servidor.** Um backup no mesmo disco se perde junto com ele.
- Eles não são cifrados e trazem e-mails, telemetria e hashes de senhas. Sessões e links pendentes ficam de fora.
- Guarde o `.env` à parte, em um cofre de senhas.
- No Linux, os arquivos são do root. Para serem seus, crie a pasta antes e defina `BACKUP_USER=1000:1000`, com o seu UID.

## Restaurar um backup

Primeiro, carregue uma cópia. Nada para, e o banco em uso não muda:

```sh
npm run restore -- aton-20261231T030000Z.dump
docker compose exec timescaledb psql -U aton -d aton_restored -c "SELECT id, name FROM organizations"
```

Para trocar o banco pelo backup:

```sh
npm run restore -- aton-20261231T030000Z.dump --apply
```

O comando para os serviços, troca os bancos, reprocessa a telemetria recebida desde o backup e sobe tudo de novo. Todos precisam entrar outra vez. O banco anterior fica guardado como `aton_before_<data>`; apague-o só depois de conferir:

```sh
docker compose exec timescaledb psql -U aton -d postgres -c "DROP DATABASE aton_before_20261231120000"
```

Em um servidor novo, traga o `.env` antigo, rode `npm run dev:up` e só então restaure. Se a `AUTH_SECRET` for outra, apague a chave antiga, como em [Login ou API indisponível](#login-ou-api-indisponível).

## Trocar um segredo

Edite o `.env` e rode `npm run dev:up`, que recria quem usa o segredo. Para gerar um valor:

```sh
node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
```

| Segredo                                                                   | Além do `dev:up`                                                           | Efeito                                        |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------- |
| `POSTGRES_*_PASSWORD`, menos a de administração                           | Nada                                                                       | Nenhum                                        |
| `POSTGRES_ADMIN_PASSWORD`                                                 | [Troque por dentro do container](#senha-do-banco-recusada), sem o `DELETE` | Nenhum                                        |
| `AUTH_SECRET`                                                             | [Apague a chave antiga](#login-ou-api-indisponível)                        | Links de confirmação pendentes não valem mais |
| `WEB_SESSION_SECRET`                                                      | Nada                                                                       | Todos entram de novo no dashboard             |
| `API_PROXY_SECRET`, `METRICS_PASSWORD`                                    | Atualize quem coleta as métricas                                           | Nenhum                                        |
| `EMQX_API_PASSWORD`, `EMQX_DASHBOARD_PASSWORD`, `MQTT_INGESTION_PASSWORD` | Nada                                                                       | O EMQX reinicia                               |
| `RESEND_API_KEY`                                                          | Revogue a antiga na Resend                                                 | Nenhum                                        |
| Senha de um equipamento                                                   | `npm run devices rotate`; veja [acima](#credencial-de-equipamento-exposta) | O equipamento precisa da nova                 |
| Autoridade dos certificados                                               | Pare tudo, apague o volume `aton_authority` e suba de novo                 | Clientes externos precisam da nova            |

Se um segredo vazou, encerre também as sessões abertas: `DELETE FROM auth.sessions`. Se foi para o Git, trocar é obrigatório: apagar do histórico não basta.
