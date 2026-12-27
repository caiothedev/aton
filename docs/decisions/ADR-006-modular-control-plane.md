# ADR-006: Control Plane modular em Fastify

**Estado:** aceita em 2026-12-26

## Contexto

Organizações, equipamentos, alertas e consultas precisam de uma API. O volume é muito menor que o da telemetria, e o desenvolvimento é individual.

## Decisão

- Um único serviço em `apps/api`, com um módulo por domínio, em Fastify e TypeScript.
- Schemas em TypeBox, que validam a entrada, definem os tipos e geram o OpenAPI.
- SQL direto com `pg`. As migrações continuam em SQL, com golang-migrate.
- O Node executa os arquivos TypeScript diretamente, sem etapa de build.
- Métricas e health checks em outra porta, para não ficarem na API pública.

## Alternativas

- **NestJS:** traz estrutura pronta, mas com decorators, injeção de dependência e mais camadas do que este serviço precisa.
- **ORM:** esconderia as políticas do banco e as funções do TimescaleDB, que são parte do desenho.
- **Um serviço por domínio:** mais operação, sem escala que justifique.

## Consequências

Mudar o schema de uma rota muda a documentação junto. Sem build, só vale a sintaxe de TypeScript que o Node sabe remover; `erasableSyntaxOnly` garante isso.

## Riscos

Sem ORM, nada confere se o SQL e os tipos combinam. Os testes de integração cobrem as rotas com o banco real.
