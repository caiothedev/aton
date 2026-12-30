# GUIA VISUAL - ᴘᴛ

Identidade visual e regras de interface do Aton. Vale para web, desktop e mobile. Os requisitos de produto estão em [docs/PLANEJAMENTO.md](docs/PLANEJAMENTO.md), seção 12.

**Em uma frase:** tinta quase preta sobre branco puro, uma única fonte, e cor somente quando ela informa algo.

## 1. Princípios

1. **A interface é monocromática; os dados têm cor.** Botões, menus, links e seleção usam tinta e cinzas. Cor aparece em dois casos: para identificar uma fonte de energia ou para sinalizar um problema.
2. **O normal é silencioso.** Um equipamento operando bem não recebe verde. Só exceções ganham cor, e por isso são vistas.
3. **Todo número tem contexto.** Valor, unidade e atualidade aparecem juntos.
4. **Dado ausente nunca é zero.** Atual, atrasado e indisponível têm aparências diferentes.
5. **Hierarquia vem de tamanho, peso e espaço.** Antes de criar uma caixa, uma borda ou uma sombra, tente resolver com espaçamento.

## 2. Cores

### 2.1 Base

| Token                    | Valor     | Uso                                           | Contraste no branco |
| ------------------------ | --------- | --------------------------------------------- | ------------------- |
| `--color-bg`             | `#ffffff` | Fundo de toda a aplicação                     | -                   |
| `--color-ink`            | `#1c1d1f` | Texto principal, ícones, ação primária, foco  | 16,9:1              |
| `--color-ink-hover`      | `#34363a` | Hover da ação primária                        | 12,1:1              |
| `--color-text-secondary` | `#565a60` | Rótulos, descrições, texto de apoio           | 6,9:1               |
| `--color-text-muted`     | `#696d74` | Timestamps, eixos, placeholder                | 5,2:1               |
| `--color-border-control` | `#868a91` | Borda de inputs, checkbox e botão secundário  | 3,5:1               |
| `--color-border`         | `#e3e5e8` | Divisores e contorno de painéis               | decorativo          |
| `--color-surface`        | `#f7f8f9` | Hover de linha, cabeçalho de tabela           | -                   |
| `--color-surface-strong` | `#f0f1f3` | Item selecionado, trilho de medidor, skeleton | -                   |

- O fundo da página é sempre `#ffffff`. Os cinzas claros marcam estados e regiões pequenas, nunca a página inteira.
- `#000000` não é usado. O ponto mais escuro é `#1c1d1f`.
- `--color-border` é claro demais para ser o único limite de um controle; para isso existe `--color-border-control`.

### 2.2 Fontes de energia

A cor pertence à entidade. Solar tem a mesma cor em toda tela, mesmo quando um filtro esconde as outras séries.

| Token             | Valor     | Entidade      | Ícone (Lucide) |
| ----------------- | --------- | ------------- | -------------- |
| `--color-solar`   | `#b97700` | Geração solar | `sun`          |
| `--color-battery` | `#0d9488` | Bateria       | `battery`      |
| `--color-grid`    | `#4a5fe0` | Rede elétrica | `utility-pole` |
| `--color-load`    | `#1c1d1f` | Consumo       | `plug`         |

O consumo usa a tinta da marca porque é a referência com que as demais fontes são comparadas.

- Essas cores valem para linhas, barras, áreas e ícones. Valores e rótulos continuam em tinta ou cinza, com a marca colorida ao lado.
- Nunca use essas cores em botões, links ou alertas.
- Bateria e rede ficam próximas em um tipo raro de daltonismo (tritanopia). Por isso, sempre acompanhe a cor de rótulo direto ou legenda.

### 2.3 Status

| Token              | Valor     | Fundo     | Uso                            | Ícone            |
| ------------------ | --------- | --------- | ------------------------------ | ---------------- |
| `--color-warning`  | `#a84300` | `#fdf4ec` | Atenção: exige acompanhamento  | `triangle-alert` |
| `--color-critical` | `#b42318` | `#fdf1f0` | Crítico, erro, ação destrutiva | `octagon-alert`  |

- Informação, sucesso e operação normal usam tinta, com ícone e texto. Não há verde de sucesso nem azul de informação.
- Status sempre combina **ícone, texto e cor**. Nunca cor sozinha.

## 3. Tipografia

Fonte única: [Inter](https://fonts.google.com/specimen/Inter), pesos 400, 500 e 600. No Next.js, carregue com `next/font/google`; no desktop e no mobile, empacote a fonte com o aplicativo.

| Estilo       | Tamanho / linha | Peso | Tracking | Uso                                       |
| ------------ | --------------- | ---- | -------- | ----------------------------------------- |
| `main-title` | 32–48 / 1,1     | 600  | -0,02em  | Indicador ou título principal, no máx. um |
| `display`    | 40 / 44         | 600  | -0,02em  | Indicador ou título principal, no máx. um |
| `metric`     | 28 / 32         | 600  | -0,02em  | Demais indicadores                        |
| `title`      | 24 / 32         | 600  | -0,015em | Título da página                          |
| `heading`    | 16 / 24         | 600  | -0,005em | Título de seção ou painel                 |
| `body`       | 14 / 20         | 400  | 0        | Texto padrão, tabelas, inputs             |
| `label`      | 14 / 20         | 500  | 0        | Botões, navegação, rótulos de campo       |
| `caption`    | 12 / 16         | 400  | 0        | Unidades, timestamps, eixos               |

- 12 px é o tamanho mínimo.
- Em telas de toque, inputs usam 16 px, para o iOS não aplicar zoom.
- Números que mudam ou se alinham em coluna usam `font-variant-numeric: tabular-nums`, para o layout não tremer a cada leitura.
- IDs e códigos também usam Inter, com `tabular-nums` e botão de copiar.
- Títulos em caixa de frase ("Estado da bateria"). Sem caixa alta em rótulos.
- Texto corrido com no máximo 70 caracteres por linha.

## 4. Espaço, forma e profundidade

**Espaçamento**, em base 4: `4, 8, 12, 16, 24, 32, 48, 64`.

- Dentro de um componente: 8 a 12.
- Entre itens relacionados: 16.
- Entre seções: 32 a 48.

**Raio:** 6 px em controles, 10 px em painéis, modais e menus. Círculo completo apenas em avatar, switch e ponto de status.

**Borda:** 1 px.

**Sombra:** somente no que flutua sobre a página (menu, tooltip, modal): `0 8px 24px rgb(28 29 31 / 0.12)`. Painéis na página não têm sombra.

**Sem vidro:** nada de _glassmorphism_ ou _liquid glass_. Superfícies são opacas: sem `backdrop-filter`, fundo translúcido com desfoque, brilho, reflexo ou refração. A única transparência é a do fundo escurecido atrás de um modal, sem desfoque.

**Barra de rolagem:** 10 px, trilho em `surface-strong` e alça em `border-control`, que passa a `text-secondary` no hover.

**Ícones:** [Lucide](https://lucide.dev), 16 px junto a texto e 20 px na navegação, traço de 1,5 px, na cor do texto ao lado. Sem emoji na interface.

## 5. Layout

| Faixa    | Largura         | Navegação                                       | Conteúdo                              |
| -------- | --------------- | ----------------------------------------------- | ------------------------------------- |
| Compacta | até 767 px      | Barra inferior com 4 destinos e "Mais"          | 1 coluna, margem 16                   |
| Média    | 768 a 1199 px   | Lateral recolhida, só ícones com tooltip, 64 px | Até 2 colunas, margem 24              |
| Ampla    | 1200 px ou mais | Lateral aberta, 240 px                          | 12 colunas, margem 32, máximo 1440 px |

Um cabeçalho de 48 px com o nome do produto fica acima de todas as páginas. A partir de 768 px, ele continua no topo ao rolar.

A lateral é branca, separada por uma borda. O seletor de organização e instalação fica no topo dela; nas telas compactas, no topo da página.

As 11 páginas são agrupadas assim:

| Grupo    | Nome na interface    | Nome no planejamento  |
| -------- | -------------------- | --------------------- |
| Operação | Visão geral          | Overview              |
| Operação | Alertas e incidentes | Alerts & Incidents    |
| Operação | Planos de energia    | Energy Plans          |
| Energia  | Geração solar        | Solar Generation      |
| Energia  | Bateria              | Battery Management    |
| Energia  | Consumo              | Energy Consumption    |
| Energia  | Rede elétrica        | Grid Monitoring       |
| Energia  | Histórico            | Historical Analytics  |
| Sistema  | Equipamentos         | Device Management     |
| Sistema  | Saúde do sistema     | System Health         |
| Sistema  | Organização          | Organization Settings |

Barra inferior nas telas compactas: Visão geral, Bateria, Alertas e Planos.

**Estrutura de toda página**, nesta ordem:

1. Título, com a ação principal à direita.
2. Linha de contexto: período, fuso horário e atualidade dos dados.
3. A resposta principal da tela.
4. Os detalhes: gráficos, tabelas e histórico.

Cada tela responde a uma pergunta. A Visão geral, por exemplo, responde "de onde vem a energia agora, e há algo errado?". Por isso começa pelo fluxo de energia e pelos alertas abertos, não por uma grade de cards iguais.

## 6. Componentes

Altura dos controles: 36 px com mouse, 44 px em toque. Todo elemento interativo tem os estados padrão, hover, foco, pressionado e desabilitado.

### Botões

| Variante   | Aparência                           | Uso                              |
| ---------- | ----------------------------------- | -------------------------------- |
| Primário   | Fundo tinta, texto branco           | Ação principal, uma por região   |
| Secundário | Fundo branco, borda de controle     | Ações alternativas               |
| Discreto   | Sem borda, fundo `surface` no hover | Ações em tabela e barra          |
| Destrutivo | Fundo crítico, texto branco         | Confirmação de ação irreversível |

O texto diz o que acontece: "Aprovar plano", não "Confirmar". Durante o envio, o botão mantém a largura, troca o texto por um spin e bloqueia novo clique.

### Links e seleção

Links em texto usam tinta com sublinhado. O item ativo na navegação usa fundo `surface-strong` e peso 500.

### Campos

Rótulo sempre visível acima do campo; placeholder não substitui rótulo. A unidade fica dentro do campo, à direita (`kW`, `%`). O erro aparece abaixo, com ícone, e diz como corrigir: "Informe um SOC entre 10% e 95%".

### Indicador

Rótulo, valor com unidade e, quando útil, comparação ou atualidade. A unidade é menor e em cinza secundário. Indicadores relacionados ficam em uma mesma faixa separada por divisores, em vez de um card para cada.

```text
Geração solar
4,82 kW
12% acima da previsão
```

### Fluxo de energia

Componente de assinatura do Aton. Solar, bateria, rede e consumo ocupam posições fixas, ligadas por linhas na cor da origem.

- A espessura da linha indica a potência; a seta indica o sentido.
- O valor em kW fica sempre visível junto à linha.
- Sem fluxo, a linha fica fina e cinza. Sem dado, fica tracejada, com "Sem dados".
- Não há partículas nem animação contínua.
- Uma lista de texto equivalente fica disponível para leitores de tela.

### Bateria

Barra horizontal com o SOC preenchido em `battery` e marcas nos limites mínimo e máximo configurados. Ao lado: percentual, estado ("Carregando a 2,1 kW") e SOH. Fora dos limites, o alerta aparece com ícone e texto; a barra não troca de cor.

### Tabelas

Texto à esquerda e números à direita, com a unidade no cabeçalho. Linhas de 44 px, só com divisores horizontais, sem zebra. O cabeçalho fica fixo ao rolar. Em telas compactas, cada linha vira um item de lista com os 2 ou 3 campos essenciais.

### Alertas e incidentes

Cada item mostra severidade, o que aconteceu, onde, há quanto tempo e a próxima ação. São ordenados por severidade e depois por tempo.

| Severidade  | Aparência                                     |
| ----------- | --------------------------------------------- |
| Informativa | Ícone `info` em tinta, sem fundo              |
| Atenção     | Ícone e rótulo em `warning`, fundo claro      |
| Crítica     | Rótulo preenchido em `critical`, texto branco |

O estado (aberto, reconhecido, resolvido) é escrito em texto, separado da severidade. Um alerta crítico fica visível até ser reconhecido; não aparece apenas em toast.

### Planos de energia

Estados: proposto, aprovado, expirado e cancelado, em rótulos neutros. Todo plano mostra o motivo da decisão, o custo estimado e a comparação com a estratégia de referência. A tela informa que se trata de uma **recomendação simulada**.

## 7. Estado dos dados

Aplica-se a todo indicador, gráfico e equipamento.

| Estado       | Aparência                                             | Texto                               |
| ------------ | ----------------------------------------------------- | ----------------------------------- |
| Atual        | Valor em tinta                                        | "Atualizado há 3 s"                 |
| Atrasado     | Valor em cinza secundário, ícone `clock` em `warning` | "Última leitura há 12 min"          |
| Indisponível | Travessão no lugar do valor                           | "Sem comunicação desde 14:02"       |
| Inválido     | Travessão e ícone `triangle-alert`                    | "Leitura descartada: fora da faixa" |
| Previsto     | Linha tracejada em gráficos                           | "Previsão"                          |
| Simulado     | Rótulo neutro no topo da página                       | "Dados simulados"                   |

O limite entre atual e atrasado vem da configuração do equipamento, não da interface.

**Estados de tela**

- **Carregando:** skeleton ou spin, nunca texto. Veja abaixo.
- **Vazio:** diga por que está vazio e ofereça a próxima ação.
- **Erro:** diga o que falhou e ofereça "Tentar novamente". Uma falha em um painel não derruba a página.
- **Conexão perdida:** faixa no topo com o horário da última atualização. Os valores passam a atrasados.
- **Sem permissão:** informe qual acesso falta e quem pode concedê-lo.

**Carregamento**

| Situação                                      | Indicador                                                |
| --------------------------------------------- | -------------------------------------------------------- |
| Abrir uma página ou painel ainda sem conteúdo | Skeleton no formato do conteúdo                          |
| Enviar um formulário ou executar uma ação     | Spin dentro do botão acionado                            |
| Trocar período ou filtro, ou paginar          | Spin no controle acionado; os dados anteriores continuam |
| Atualização automática ou em tempo real       | Nenhum                                                   |

- **Nenhum texto na tela indica carregamento**, como "Carregando..." ou "Aguarde". Para leitores de tela, o skeleton tem um `aria-label` e o botão usa `aria-busy`.
- Skeleton e spin não aparecem juntos na mesma região, e não há spin de página inteira.
- O skeleton usa blocos opacos em `surface-strong`, com as dimensões do conteúdo final, para a tela não pular. Sem faixa de brilho passando.
- O spin é o ícone `loader-circle`, de 16 px, na cor do texto que substitui.
- "Carregando" como estado da bateria é um dado e continua em texto.

## 8. Gráficos

| Pergunta                        | Forma                                            |
| ------------------------------- | ------------------------------------------------ |
| Como a potência variou?         | Linha                                            |
| Quanta energia por hora ou dia? | Barras                                           |
| De onde veio a energia?         | Barras empilhadas                                |
| O real seguiu a previsão?       | Linha sólida e tracejada, com faixa de incerteza |
| Qual estratégia custa menos?    | Barras horizontais com valor direto              |

- Linhas de 2 px. Grade horizontal em `--color-border`; sem grade vertical.
- **Um eixo Y por gráfico.** Potência (kW) e SOC (%) ficam em dois gráficos alinhados pelo mesmo eixo de tempo.
- Barras começam no zero.
- Falta de leitura é uma interrupção na linha. Não ligue os pontos.
- Até 4 séries, com rótulo direto. A partir de 2, inclua legenda.
- Tooltip com linha vertical, horário, fuso, valores e unidades; também acessível pelo teclado.
- Todo gráfico oferece a visualização em tabela.
- Séries sem fonte de energia (latência, consumer lag) usam tinta. Para comparar percentis, use tinta, `#565a60` e `#868a91`, com rótulo direto.
- Mapas de calor usam uma única cor, do claro ao escuro.

## 9. Números e texto

- **A interface é em português do Brasil** (`lang="pt-BR"`), incluindo erros, textos de acessibilidade e notificações. Código, eventos e rotas da API seguem em inglês.
- Use sempre o mesmo termo: instalação (_site_), equipamento (_asset_, _device_), previsão (_forecast_), plano de energia (_energy plan_).
- Mantenha as siglas SOC e SOH. Na primeira ocorrência da tela, explique: Estado de carga (SOC)" e "Estado de saúde (SOH)".
- Na Saúde do sistema, termos técnicos sem tradução consagrada ficam em inglês: _consumer lag_, _throughput_, p95.
- **Potência é kW; energia é kWh.** Nunca use uma no lugar da outra.
- Espaço entre valor e unidade (`4,82 kW`), exceto em `%` (`78,5%`).
- Formate com `Intl.NumberFormat('pt-BR')`: vírgula decimal, ponto de milhar.
- Casas decimais: potência e energia 2, SOC e SOH 1, temperatura 1, tensão 1.
- **Sentido em palavras, não em sinal:** "Importando 1,20 kW", "Descarregando 0,64 kW". Em gráficos com valores negativos, o eixo nomeia os dois lados.
- Horários no fuso da **instalação**, com o fuso visível: `14:02 (BRT)`.
- Tempo relativo até 24 horas; depois, data e hora. O horário exato fica no tooltip.
- Tom direto e específico. "Bateria 02 sem comunicação há 12 min", não "Ops, algo deu errado".

## 10. Movimento

- Hover e foco: 120 ms. Menus e modais: 180 ms, `ease-out`.
- **O que aparece e some fica na página, invisível.** Modais, menus e tooltips usam `opacity: 0` e `pointer-events: none` em vez de `display: none`, com `transition` de opacidade para surgir e sumir. A classe `fade` do CSS global faz isso.
- Invisível também é inacessível: a mesma classe aplica `visibility: hidden` ao fim da transição, para o elemento não receber foco nem ser lido por leitores de tela.
- `display: none` continua valendo para o que muda com a largura da tela, como a navegação lateral e a barra inferior.
- Valores em tempo real trocam sem animação e sem piscar.
- Só o carregamento tem animação contínua: o spin gira em 800 ms e o skeleton pulsa em 1600 ms.
- Com `prefers-reduced-motion`, remova as transições e animações; skeleton e spin ficam parados.

## 11. Acessibilidade

Meta: WCAG 2.2 AA.

- Contraste mínimo de 4,5:1 em texto e 3:1 em controles e marcas de gráfico.
- Foco sempre visível: contorno de 2 px em tinta, afastado 2 px do elemento.
- Tudo funciona por teclado, na ordem visual. Modais prendem e devolvem o foco.
- Áreas de toque de 44 px.
- Botões só com ícone têm nome acessível e tooltip.
- Novos alertas críticos são anunciados por `aria-live`; leituras em tempo real não são.
- A interface funciona com zoom de 200%.

## 12. Plataformas

|                | Web                                             | Desktop (Tauri)                      | Mobile (React Native)         |
| -------------- | ----------------------------------------------- | ------------------------------------ | ----------------------------- |
| Escopo         | Completo                                        | Completo                             | Instalação, bateria e alertas |
| Igual em todas | Cores, fonte, ícones, termos, estados dos dados | ←                                    | ←                             |
| Adapta         | -                                               | Barra de título e atalhos do sistema | Navegação e gestos nativos    |

## 13. Tokens

Fonte de verdade para o código. Componentes usam tokens, nunca valores soltos. Ficam no CSS global de `apps/web`, no `@theme` do Tailwind, que gera as classes (`bg-ink`, `rounded-control`); extraia para um pacote compartilhado quando o aplicativo mobile precisar dele.

```css
/* Os tokens do Tailwind saem todos no CSS, porque os CSS Modules também os usam. */
@theme static {
    --color-bg: #ffffff;
    --color-surface: #f7f8f9;
    --color-surface-strong: #f0f1f3;
    --color-ink: #1c1d1f;
    --color-ink-hover: #34363a;
    --color-text-secondary: #565a60;
    --color-text-muted: #696d74;
    --color-border: #e3e5e8;
    --color-border-control: #868a91;

    --color-solar: #b97700;
    --color-battery: #0d9488;
    --color-grid: #4a5fe0;
    --color-load: var(--color-ink);

    --color-warning: #a84300;
    --color-warning-bg: #fdf4ec;
    --color-critical: #b42318;
    --color-critical-bg: #fdf1f0;

    /* --font-inter é definida pelo next/font */
    --font-sans: var(--font-inter), system-ui, sans-serif;

    --font-weight-medium: 500;
    --font-weight-semibold: 600;

    --text-main-title: clamp(2rem, 1.42rem + 2.47vw, 3rem);
    --text-main-title--line-height: 1.1;
    --text-main-title--letter-spacing: -0.02em;
    --text-main-title--font-weight: 600;
    --text-display: 40px;
    --text-display--line-height: 44px;
    --text-display--letter-spacing: -0.02em;
    --text-display--font-weight: 600;
    --text-metric: 28px;
    --text-metric--line-height: 32px;
    --text-metric--letter-spacing: -0.02em;
    --text-metric--font-weight: 600;
    --text-label: 14px;
    --text-label--line-height: 20px;
    --text-label--font-weight: 500;
    /* Sem peso: usa o do texto em volta. */
    --text-caption: 12px;
    --text-caption--line-height: 16px;

    /* gap-2 são 8px: a mesma escala de --space-2. */
    --spacing: 4px;
    --breakpoint-md: 768px;
    --breakpoint-lg: 1200px;

    --radius-control: 6px;
    --radius-panel: 10px;
    --shadow-float: 0 8px 24px rgb(28 29 31 / 0.12);

    --animate-spin: spin 800ms linear infinite;
    --animate-skeleton: skeleton 1600ms ease-in-out infinite;

    @keyframes spin {
        to {
            transform: rotate(360deg);
        }
    }

    @keyframes skeleton {
        50% {
            opacity: 0.5;
        }
    }
}

:root {
    color-scheme: light;

    /* Para os CSS Modules, até a migração terminar. */
    --space-1: 4px;
    --space-2: 8px;
    --space-3: 12px;
    --space-4: 16px;
    --space-6: 24px;
    --space-8: 32px;
    --space-12: 48px;
    --space-16: 64px;

    --duration-fast: 120ms;
    --duration-base: 180ms;
}

body {
    background: var(--color-bg);
    color: var(--color-ink);
    font: 400 14px/20px var(--font-sans);
}

:focus-visible {
    outline: 2px solid var(--color-ink);
    outline-offset: 2px;
}
```

## 14. Checklist de revisão

- [ ] Fundo branco, texto em tinta e somente Inter.
- [ ] Nenhuma cor, espaço ou raio fora dos tokens.
- [ ] Cor usada só para fonte de energia ou problema, sempre com texto.
- [ ] No máximo uma ação primária por região.
- [ ] Todo número com unidade; toda leitura com atualidade.
- [ ] Período e fuso horário visíveis.
- [ ] Atrasado, indisponível, vazio, carregando e erro implementados.
- [ ] Carregamento com skeleton ou spin, sem texto.
- [ ] Nenhum efeito de vidro: superfícies opacas, sem desfoque.
- [ ] Navegação por teclado e foco visível testados.
- [ ] Conferido em 375, 768 e 1440 px.

## 15. Decisões em aberto

- **Tema escuro:** fora do escopo. Se entrar, terá valores próprios testados, não uma inversão automática.
- **Logo:** até existir um símbolo, use o nome em Inter 600, na cor tinta.

by caiothedev<br />
#design
