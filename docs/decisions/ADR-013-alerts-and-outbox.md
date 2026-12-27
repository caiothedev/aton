# ADR-013: Alertas por estado e outbox transacional

**Estado:** aceita e implementada em 2026-12-27

## Contexto

Alertas dependem de limites cadastrados, de leituras que chegam atrasadas e do tempo: a falta de comunicação é a ausência de eventos. Cada mudança precisa chegar a outros serviços sem que o banco e o Redpanda fiquem em desacordo.

## Decisão

- **Avaliação por estado:** o serviço `alert-monitor` compara, a cada 5 segundos, o estado atual de cada equipamento com os limites dele. Um índice único garante no máximo um alerta ativo por equipamento e regra.
- **Desconhecido não é normal:** um dado atrasado não abre nem resolve alertas de valor, porque nada diz sobre o presente.
- **Resolução automática:** só depois de 60 segundos sem a condição, para um valor que oscila no limite não abrir vários alertas. Reconhecer é um ato à parte e vale também depois da resolução.
- **Outbox:** um gatilho grava o evento na transação que muda o alerta, venha ela do monitor ou da API. O `outbox-relay` publica em `alert.events` e apaga a mensagem depois da confirmação.
- Cada serviço tem o próprio papel no banco, com o mínimo de permissões.

## Alternativas

- **Avaliar cada leitura no processador:** reage antes, mas liga a gravação da telemetria às regras, exige tratar leituras fora de ordem e não detecta silêncio.
- **Publicar direto da API e do monitor:** uma falha entre o commit e a publicação perderia o evento, ou anunciaria algo que não aconteceu.
- **Captura de mudanças do WAL (Debezium):** dispensa a consulta periódica, mas traz outra plataforma para operar.
- **Um tópico com os eventos de todo o cadastro:** ninguém o consumiria hoje. O outbox aceita outros tópicos quando houver uso.

## Consequências

Reiniciar o monitor não perde nada: a próxima avaliação parte do banco. Históricos importados não geram alertas de valor antigos. A entrega dos eventos é at-least-once, na ordem de cada alerta, e a repetição mantém o `event_id`.

## Riscos

- Um valor que sai do limite e volta entre duas avaliações não gera alerta.
- Cada avaliação lê todos os equipamentos. O custo com muitos ainda não foi medido.
- Só uma instância de cada serviço trabalha por vez; as demais ficam de reserva.
