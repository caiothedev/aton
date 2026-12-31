# ADR-021: Sessões e limites fora da memória

Substitui, no [ADR-015](ADR-015-web-session.md), a decisão de guardar as sessões na memória do dashboard.

## Contexto

As sessões do dashboard e as contagens de tentativas viviam em um processo. Reiniciar tirava todos da conta e zerava os bloqueios, e não podia haver uma segunda instância.

## Decisão

**Sessões**

- A sessão já existia no banco, criada pela API. O cookie do navegador passa a levar o token dela, cifrado com AES-256-GCM e a `WEB_SESSION_SECRET`. Só o servidor do dashboard o abre.
- Os prazos, 1 hora parada e 12 horas ao todo, são conferidos pela API no banco. Sair apaga a sessão lá, então uma cópia do cookie para de valer.
- A memória guarda só os access tokens, como cache.

**Limites**

- As contagens de senha, conta, e-mail e convite ficam em `auth.rate_limits`. A chave é um HMAC, para a tabela não guardar e-mails nem endereços. A tabela é `UNLOGGED`: uma queda do banco zera as contagens, em troca de escritas baratas.
- O limite geral, 1.200 requisições por minuto por pessoa, e o de tokens recusados ficam na memória de cada instância. Consultar o banco a cada requisição custaria mais do que ele protege.
- O dashboard informa à API o endereço de quem o usa, com um segredo que prova a origem. Só faz isso atrás de um proxy que preencha `X-Forwarded-For` (`TRUST_PROXY=true`).

## Alternativas

- **Redis:** o comum para isso, mas seria mais um serviço para um volume que o banco atende.
- **Um identificador no cookie e outra tabela de sessões:** dobraria um estado que a API já tem.

## Consequências

Trocar a `WEB_SESSION_SECRET` tira todos da conta. Todas as instâncias precisam da mesma.

## Riscos

- Sem o banco, ninguém entra. Já era assim: as contas estão nele.
- Sem `TRUST_PROXY`, todos os usuários do dashboard contam como um endereço só. No ambiente local não faz diferença.
