# ADR-012: Cadastro de equipamentos no PostgreSQL

**Estado:** aceita e implementada em 2026-12-26. Substitui, no [ADR-009](ADR-009-device-identity.md), onde a credencial fica e como é trocada.

## Contexto

As credenciais viviam dentro do EMQX e em um arquivo local. Recriar o container perdia o cadastro, e uma queda abrupta podia desfazer uma revogação recente.

## Decisão

A API cadastra o equipamento e guarda o hash da senha no PostgreSQL. O EMQX consulta esse cadastro ao autenticar. Identidade, formato do usuário e ACL do ADR-009 não mudam.

- O papel `aton_emqx` só lê credenciais ativas. A API grava o hash, mas não consegue lê-lo.
- A senha é aleatória, de 192 bits, e aparece uma única vez, na resposta que a emite.
- Trocar ou revogar grava no banco e depois derruba a conexão pela API do EMQX.
- O cache de autenticação do EMQX fica desligado. Ligado, que é o padrão, ele aceitou uma credencial removida por mais de 45 segundos.
- A credencial da ingestão continua no EMQX, para ela não depender do banco.

## Alternativas

- **A API replica para o EMQX:** o broker não depende do banco, mas há duas cópias para manter iguais.
- **Certificados (mTLS):** continua sendo o destino quando houver TLS.

## Consequências

Uma fonte de verdade só, com auditoria e na mesma transação do cadastro.

## Riscos

Com o banco fora do ar, novas conexões são recusadas. Testado com o banco parado: as abertas continuam publicando, a ingestão não é afetada e as recusadas voltam a entrar depois que ele retorna. Isso levou de menos de 1 a 17 segundos, porque o EMQX verifica o banco a cada 15 e não permite mudar esse intervalo.

Falta medir a reconexão de muitos equipamentos ao mesmo tempo, em que cada um faz uma consulta. Se for um problema, a alternativa da réplica volta à mesa.
