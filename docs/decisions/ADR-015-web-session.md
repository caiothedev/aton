# ADR-015: Sessão do dashboard no servidor

**Estado:** aceita e implementada em 2026-12-27. O [ADR-017](ADR-017-own-accounts.md) trocou o provedor OIDC por contas próprias; a sessão no servidor continua como descrita aqui.

## Contexto

O dashboard entra pelo provedor OIDC e usa a API com um access token de 5 minutos. Um token ao alcance do JavaScript pode ser levado por qualquer script injetado na página.

## Decisão

- O servidor do Next.js faz o login, com código de autorização e PKCE, e guarda os tokens. O navegador recebe só um cookie `HttpOnly` com um identificador aleatório.
- As páginas leem a API no servidor. O que o navegador precisar chamar passa por `/api/v1` do próprio dashboard, que repassa à API com o token da sessão. Não há CORS.
- O token é renovado antes de vencer. Se o provedor recusar, a sessão acaba e a pessoa entra de novo; se ele estiver fora do ar, a sessão continua.
- Toda escrita exige o cabeçalho `Origin` do dashboard, e o cookie é `SameSite=Lax`.
- As sessões ficam na memória do processo. Vencem depois de 1 hora sem uso ou 12 horas ao todo.
- Os tipos das respostas vêm direto dos esquemas da API, no mesmo repositório, sem código gerado.

## Alternativas

- **Token no navegador:** dispensa sessão no servidor, mas expõe o token e exige CORS.
- **Tokens cifrados no cookie:** sobrevivem a um reinício, mas os três juntos podem passar do limite de 4 KB, e sair não invalidaria uma cópia do cookie.
- **Sessões no banco:** permitem várias instâncias, ao custo de mais uma tabela com segredos. É o caminho quando houver mais de uma.

## Consequências

O tempo real do [ADR-014](ADR-014-real-time-updates.md) passa pelo repasse, então o dashboard pode usar `EventSource`: o cookie vai junto. Desktop e mobile continuam falando direto com a API, com os próprios tokens.

## Riscos

- Reiniciar o dashboard encerra as sessões. Quem ainda tem a do provedor volta sem digitar a senha.
- Só pode haver uma instância.
- O cliente `aton-web` continua público, protegido por PKCE. Com um servidor, poderia ter também um segredo.
