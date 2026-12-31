# Segurança - ᴘᴛ

## Relatar uma vulnerabilidade

Use o [relato privado do GitHub](https://github.com/caiothedev/aton/security/advisories/new). Não abra uma issue pública nem publique detalhes antes da correção.

Inclua a versão (o commit), os passos para reproduzir e o que alguém conseguiria fazer com a falha. Teste só no seu próprio ambiente, com dados seus.

Este é um projeto mantido por uma pessoa: não há prazo garantido nem recompensa.

## O que é atendido

Só a versão mais recente da `main`. O projeto ainda não está pronto para controlar equipamentos reais.

## Como o projeto se protege

- O que cada parte pode fazer e o que ainda está exposto: [modelo de ameaças](docs/architecture/THREAT_MODEL.md).
- O que fazer se uma senha vazar: [troca de segredos](docs/operations/RUNBOOK.md#trocar-um-segredo).
- A cada mudança e toda semana, o CI procura segredos no histórico e falhas conhecidas nas dependências e nas imagens.
