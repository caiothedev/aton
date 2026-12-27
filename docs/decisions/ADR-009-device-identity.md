# ADR-009: Identidade e credencial por equipamento

**Estado:** aceita em 2026-12-26. O [ADR-012](ADR-012-device-registry.md) mudou onde a credencial fica e como é trocada.

## Contexto

Os equipamentos simulados dividiam uma credencial que publicava em qualquer
tópico. Como a identidade vem do tópico, um equipamento comprometido poderia
falsificar leituras de outra organização.

## Decisão

- Cada equipamento tem usuário `organization/site/asset` e senha aleatória. O
  broker guarda só o hash.
- Uma única regra de ACL, montada com o usuário, libera apenas o próprio tópico.
- O client ID é sempre o usuário autenticado. Sem isso, um equipamento poderia usar
  o ID da ingestão e tomar a sessão dela, com a fila.
- Cadastro, troca e revogação pela API do EMQX, derrubando a conexão aberta.
- No ambiente local, as senhas ficam em um arquivo fora do Git, para o simulador.

## Alternativas

- **Certificado por equipamento (mTLS):** identidade mais forte, sem segredo
  trafegado. Exige uma autoridade certificadora e renovação. É o caminho natural
  quando houver TLS.
- **JWT:** dispensa cadastro no broker, mas revogar antes da expiração é difícil.
- **Autenticação no PostgreSQL:** será útil quando a API cadastrar equipamentos na
  Fase 4; hoje não há tabela de equipamentos.
- **Senhas derivadas de um segredo mestre:** nada a guardar, mas um vazamento
  comprometeria toda a frota.

## Consequências

Vazar uma credencial afeta um equipamento. Duas conexões com o mesmo usuário se
derrubam, o que também denuncia uma credencial copiada.

## Riscos

Sem TLS, a senha trafega aberta, o que só é aceitável em `127.0.0.1`. A ACL depende
de o usuário não conter curingas; o cadastro valida o formato.
