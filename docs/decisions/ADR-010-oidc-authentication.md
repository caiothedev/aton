# ADR-010: Autenticação por OIDC

**Estado:** substituída em 2026-12-27 pelo [ADR-017](ADR-017-own-accounts.md)

## Contexto

Web, desktop e mobile precisam entrar com o mesmo usuário. Guardar senhas próprias traria recuperação, bloqueio e segundo fator para manter.

## Decisão

- A API só valida access tokens: assinatura RS256, emissor, validade e audiência `aton-api`.
- Keycloak no ambiente local. Outro provedor serve, desde que emita JWT com essa audiência.
- A pessoa é identificada por emissor e `sub`. O e-mail pode mudar e nunca é usado como chave.
- O cadastro em `users` é criado no primeiro acesso. Organizações e papéis ficam no nosso banco, não no token.
- O dashboard usará o cliente `aton-web`, com código de autorização e PKCE.

## Alternativas

- **Senhas próprias:** menos uma peça, mas toda a segurança de credenciais passa a ser nossa.
- **Papéis no token:** evitam uma consulta, mas uma revogação só valeria quando o token vencesse.
- **Provedor gerenciado:** menos operação, porém o projeto deixaria de rodar sem uma conta externa.

## Consequências

Remover alguém de uma organização vale na requisição seguinte. Se o provedor cair, quem já tem token continua enquanto ele e as chaves em memória valerem.

## Riscos

Um token vazado vale até vencer, em 5 minutos. O Keycloak local roda em modo de desenvolvimento, e o cliente `aton-local` aceita usuário e senha direto; nenhum dos dois pode ir para um ambiente publicado.
