# ADR-018: Base dos aplicativos mobile e desktop

**Estado:** aceita em 2026-12-28; só a base está implementada

## Contexto

O planejamento prevê o mobile em React Native e o desktop em Tauri 2, para Windows, Linux e macOS. Faltava decidir como cada um entra no repositório.

## Decisão

- **Mobile:** React Native com Expo, em `apps/mobile`, como workspace do npm. Os tipos entram no `npm run check`.
- **Desktop:** um pacote do Cargo em `apps/desktop`, sem `package.json`. A versão do Rust fica em `rust-toolchain.toml`, e o CI analisa o código nos três sistemas.

## Alternativas

- **React Native sem Expo:** exige manter os projetos nativos de Android e iOS desde o começo.
- **Electron:** embute um navegador em cada instalação e não usa Rust.

## Consequências

O Expo fixa as versões do React e do React Native, então o mobile usa um React diferente do dashboard, instalado na própria pasta. As versões sobem juntas, com `npx expo install --fix`.

O `npm run check` não cobre o desktop: quem mexe nele roda também `npm run desktop:check`.

## Riscos

A interface do desktop ainda não foi definida. O dashboard depende de um servidor Next.js, com a sessão do [ADR-015](ADR-015-web-session.md), e não pode ser empacotado como está. Será preciso escolher entre abrir o endereço do dashboard na janela e escrever uma interface que fale direto com a API.
