# ADR-014: Tempo real por SSE, com avisos do banco

**Estado:** aceita e implementada em 2026-12-27

## Contexto

O dashboard precisa mostrar o estado dos equipamentos e os alertas sem ficar perguntando. Os dados só vão do servidor para o cliente, e cada usuário só pode ver as próprias organizações.

## Decisão

- **Server-Sent Events**, uma conexão por instalação, autenticada com o mesmo access token das outras rotas.
- **Avisos:** gatilhos no PostgreSQL usam `NOTIFY` para dizer qual instalação mudou. A API ouve por uma conexão própria e relê o estado com as permissões do usuário antes de enviar.
- **Estado, não eventos:** a conexão começa com o retrato completo e depois envia só o que mudou, no máximo uma vez por segundo. Reconectar recomeça do retrato, então não há lacuna para recuperar.
- **Releitura a cada 10 segundos**, mesmo sem aviso. Um equipamento fica atrasado só porque o tempo passou, o acesso pode ter sido retirado, e um aviso pode se perder. Sem mudança, a API envia `ping`, para o cliente notar uma conexão que parou.
- A conexão termina quando o token vence, em 5 minutos, e o cliente volta com um novo.

## Alternativas

- **WebSocket:** traz comunicação nos dois sentidos, que ninguém usaria, e um protocolo próprio de mensagens.
- **A API consumir o Redpanda:** mostraria leituras antes de estarem gravadas, repetiria na API as regras de ordem e exigiria filtrar cada evento por usuário.
- **Consultas periódicas do cliente:** mais simples, mas troca atraso por carga, mesmo quando nada muda.

## Consequências

O que chega é sempre o que as outras rotas responderiam. Valores intermediários dentro de um segundo não são enviados; o histórico os tem. A API passa a depender de recursos do PostgreSQL, e não só de SQL.

## Riscos

- `EventSource`, do navegador, não envia o cabeçalho de autorização. No dashboard, o servidor o acrescenta ([ADR-015](ADR-015-web-session.md)); outros clientes precisam ler a resposta com `fetch`. O token não pode ir na URL, que aparece em logs.
- Cada conexão faz até uma leitura por segundo no banco. O limite é de 10 por usuário e 200 por instância; a capacidade real não foi medida.
- `NOTIFY` serializa os commits que o usam. Com muitos processadores gravando ao mesmo tempo, isso pode limitar a escrita.
