# ADR-004: TimescaleDB para séries temporais

**Estado:** aceita em 2026-12-26

## Contexto

As consultas são por equipamento e período, sobre dados que só crescem. O planejamento pede para decidir entre uma ou duas instâncias.

## Decisão

Uma instância PostgreSQL com TimescaleDB, que servirá também ao Control Plane. Uma hypertable por tipo de leitura, com colunas tipadas e chunks de 1 dia. O processador usa um papel que só lê e insere. Migrações em SQL com golang-migrate.

## Alternativas

- **Duas instâncias:** isolamento melhor, mas dobra a operação sem carga que justifique.
- **Tabela única com JSONB:** aceita tipos novos sem migração, porém perde tipos, unidades explícitas e compressão eficiente.
- **InfluxDB ou ClickHouse:** outra tecnologia para um volume que ainda não foi medido.

## Consequências

Um tipo de leitura novo exige migração. SQL único para telemetria e cadastro.

## Riscos

Escrita intensa pode afetar o Control Plane; separar se a medição mostrar. Retenção e compressão seguem em aberto: hoje nada é apagado.
