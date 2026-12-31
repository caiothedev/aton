# ADR-020: TLS entre os serviços

## Contexto

Equipamentos mandavam a senha em claro, e os serviços falavam sem cifra entre si e com o banco.

## Decisão

- MQTT, Kafka, administração do Redpanda, PostgreSQL, EMQX e a API entre os serviços só atendem com TLS. O cliente confere o certificado e o nome do servidor, e não há opção para desligar.
- Um container, `certificates`, cria uma autoridade local e um certificado para cada servidor, a cada subida, se faltar ou se estiver a menos de 60 dias de vencer. A chave da autoridade fica em um volume que nenhum serviço monta; cada servidor recebe só a própria.
- O PostgreSQL recusa qualquer conexão de rede sem TLS (`pg_hba.conf`). Pelo socket, dentro do container, entra sem senha, para a administração.
- Equipamentos continuam se identificando por senha ([ADR-009](ADR-009-device-identity.md)), agora cifrada.
- A API também atende HTTP em uma porta publicada só em `127.0.0.1`, para as ferramentas locais e o emulador do celular.
- O dashboard em HTTPS é um serviço opcional do Compose, com Caddy. Em `http://localhost`, o navegador já trata a origem como segura.

## Alternativas

- **Service mesh:** certificados automáticos e identidade mútua, mas pesado demais para um Compose.
- **mTLS entre os serviços:** protegeria o Redpanda, que hoje aceita qualquer cliente da rede. É o próximo passo, com SASL como opção.
- **Certificados públicos:** não existem para nomes internos.

## Consequências

Em produção, a autoridade local serve para a rede interna. O que o público acessa, inclusive o MQTT dos equipamentos, precisa de um certificado reconhecido, ou da autoridade gravada em cada equipamento.

## Riscos

- Um certificado renovado só vale depois de reiniciar o serviço dele. Sem nenhuma subida por mais de um ano, eles vencem e tudo para.
- Quem acessa o volume `authority` emite certificados aceitos por todos.
