# ADR-011: Isolamento entre organizações

**Estado:** aceita e implementada em 2026-12-26.

## Contexto

Todas as organizações dividem o mesmo banco. Um filtro esquecido em uma consulta exporia dados de outra.

## Decisão

- **Cadastro:** as rotas verificam o papel, e o PostgreSQL repete a verificação com row-level security. A API informa o usuário em `app.user_id`, por transação; sem ele, nada aparece.
- **Papel próprio:** `aton_api` não é dono das tabelas, não lê a telemetria e só cria usuários e organizações por funções específicas.
- **Telemetria:** views com `security_barrier`, filtradas pelas organizações do usuário. A API tem acesso às views, não às tabelas nem aos agregados. O estado atual fica em uma tabela comum, com row-level security.
- Quem não é membro recebe 404, não 403.

## Alternativas

- **RLS também na telemetria:** testado no TimescaleDB 2.32.3, que recusa RLS junto com compressão e também recusa agregados contínuos sobre tabelas com RLS.
- **Só filtros na API:** uma única consulta errada bastaria para vazar.
- **Um schema ou banco por organização:** isolamento forte, mas multiplica migrações e conexões.

## Consequências

Cada requisição abre uma transação e consulta o vínculo. Uma tabela nova só fica protegida se a migração criar a política dela.

## Riscos

- As políticas protegem contra consultas erradas, não contra quem consiga executar SQL qualquer pela API, porque poderia trocar `app.user_id`. Todo valor vai como parâmetro.
- Identificadores de organização são globais, por causa dos tópicos MQTT. Tentar criar um que existe revela que ele está em uso.
- Telemetria anterior ao cadastro poderia ser assumida por quem criasse uma organização com o mesmo identificador. A migração reserva esses identificadores em organizações sem membros. Daí em diante só equipamentos cadastrados publicam.
