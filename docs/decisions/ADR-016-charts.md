# ADR-016: Gráficos próprios em SVG

**Estado:** aceita e implementada em 2026-12-27

## Contexto

O [DESIGN.pt-br.md](../../DESIGN.pt-br.md) pede linha interrompida quando falta leitura, tooltip pelo teclado, rótulo direto nas séries e uma tabela equivalente para todo gráfico.

## Decisão

Componentes próprios em SVG com React. O D3 entra só nos cálculos de escala e de curva, sem manipular a página.

## Alternativas

- **Biblioteca de componentes, como Recharts:** começa mais rápido, mas esses requisitos exigiriam contornar o padrão dela.
- **Biblioteca em canvas, como uPlot:** aguenta muito mais pontos, porém o conteúdo não é acessível a leitores de tela.

## Consequências

O código dos gráficos é nosso para manter. São poucos tipos: linha, barras e barras empilhadas.

## Riscos

Um dia de leituras tem 1.440 pontos por série, o que o SVG comporta. Períodos longos precisam usar os agregados.
