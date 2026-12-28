# ADR-017: Contas próprias com a Better Auth

**Estado:** aceita e implementada em 2026-12-27. Substitui o [ADR-010](ADR-010-oidc-authentication.md) e, no [ADR-015](ADR-015-web-session.md), a parte do login.

## Contexto

O Keycloak era mais um serviço para operar, e a tela de entrada ficava fora do projeto e do nosso design. Queremos as contas dentro do Aton, sem escrever por conta própria a parte delicada: hash de senhas, sessões e assinatura de tokens.

## Decisão

- A [Better Auth](https://better-auth.com) roda dentro da API. Só quatro rotas são expostas, em `/api/auth`: `sign-in`, `sign-up`, `token` e `sign-out`. As outras da biblioteca não têm endereço.
- Entrar devolve um token de sessão, válido por 12 horas. Ele só serve para pedir access tokens de 5 minutos, que são o que as demais rotas aceitam: RS256, emissor `aton` e audiência `aton-api`.
- O emissor é um nome, não um endereço. A pessoa continua identificada por emissor e `sub`, nunca pelo e-mail, e mudar de domínio não a separa das suas organizações.
- As contas ficam no esquema `auth`, com o papel `aton_auth`. O papel `aton_api`, que atende as demais rotas, não alcança senhas nem chaves. A chave privada é cifrada com `AUTH_SECRET`.
- Dez senhas erradas em 15 minutos bloqueiam aquela conta pelo resto da janela.
- As telas são do dashboard. O servidor dele guarda os dois tokens, e o navegador continua recebendo só um cookie `HttpOnly`. O repasse de `/api/v1` não alcança `/api/auth`.

## Alternativas

- **Keycloak com um tema:** mantém recuperação de senha e segundo fator prontos, ao custo de operar o serviço.
- **Provedor gerenciado:** menos responsabilidade, mas o projeto deixaria de rodar sem uma conta externa.
- **Sem biblioteca:** toda a segurança de credenciais seria código nosso.

## Consequências

Há um serviço a menos. As senhas passam a estar no nosso banco: backups, atualizações da biblioteca e resposta a incidentes são responsabilidade nossa.

Quem entrou pelo Keycloak com uma conta de demonstração mantém as organizações: o script que cria essas contas religa o cadastro pelo ID.

## Riscos

- **Não há recuperação nem troca de senha, confirmação de e-mail ou segundo fator.** A recuperação e a confirmação dependem de um serviço de envio de e-mail. Nada disso pode faltar em um ambiente publicado.
- Qualquer pessoa pode criar uma conta, com um e-mail que não foi confirmado. Ela não vê nada até ser incluída, pelo ID, em uma organização, mas o nome e o e-mail exibidos podem não ser dela.
- Criar uma conta revela se um e-mail já está cadastrado.
- Os limites de tentativas ficam na memória de uma instância, e quem souber o e-mail de alguém consegue bloquear a entrada dessa pessoa por 15 minutos.
- Um access token vazado vale até vencer, em 5 minutos.
