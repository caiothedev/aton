# ADR-019: E-mails pela Resend

## Contexto

Recuperar a senha, confirmar o e-mail e convidar alguém dependem de enviar e-mails, o que o [ADR-017](ADR-017-own-accounts.md) deixou pendente.

## Decisão

- A API envia pela [Resend](https://resend.com), direto pela rota HTTP, sem a biblioteca deles: é uma chamada só.
- Cada envio tem até 3 tentativas com a mesma chave de idempotência, então repetir não entrega duas vezes.
- Sem `RESEND_API_KEY`, o texto vai para o log da API. Só vale com `ENVIRONMENT=local`; em qualquer outro, a API não sobe sem a chave.
- Links de e-mail abrem uma página com um botão. Abrir o link não muda nada: filtros de e-mail visitam os links antes da pessoa.
- Os tokens de senha e de convite são guardados como hash. O de confirmação é assinado e não é guardado.
- Aceitar um convite ou trocar a senha também confirma o e-mail: só quem recebe naquele endereço tem o link.
- Sem confirmar, a pessoa entra, mas não cria organização nem convida.
- Um convite vale 7 dias, para um e-mail e uma organização. Convidar de novo troca o link. Só um proprietário convida outro.

## Alternativas

- **SMTP próprio:** sem terceiros, mas a entrega depende de reputação de domínio, que leva tempo e manutenção.
- **Fila no banco, como a dos alertas:** sobreviveria a uma queda da Resend. Por ora, quem pediu vê a falha e tenta de novo.

## Consequências

A Resend recebe o endereço e o texto de cada mensagem, com os links. Está na política de privacidade.

## Riscos

- Com a Resend fora do ar, ninguém recupera a senha.
- Um pedido de senha nova que falha no envio não avisa a pessoa, porque avisar revelaria que a conta existe. A falha fica no log.
