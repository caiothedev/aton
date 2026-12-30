# VISUAL GUIDE - ᴇɴ

Aton's visual identity and interface rules. They apply to web, desktop and mobile. The product requirements are in [docs/PLANEJAMENTO.md](docs/PLANEJAMENTO.md), section 12.

The interface is in Brazilian Portuguese, so the interface text quoted here stays in Portuguese, with a translation in parentheses where needed.

**In one sentence:** near-black ink on pure white, a single typeface, and color only when it conveys something.

## 1. Principles

1. **The interface is monochrome; the data has color.** Buttons, menus, links and selection use ink and grays. Color appears in two cases: to identify an energy source or to signal a problem.
2. **Normal is quiet.** Equipment that is working well does not get green. Only exceptions get color, and that is why they are noticed.
3. **Every number has context.** Value, unit and freshness appear together.
4. **Missing data is never zero.** Current, delayed and unavailable look different.
5. **Hierarchy comes from size, weight and space.** Before adding a box, a border or a shadow, try to solve it with spacing.

## 2. Colors

### 2.1 Base

| Token                    | Value     | Use                                                | Contrast on white |
| ------------------------ | --------- | -------------------------------------------------- | ----------------- |
| `--color-bg`             | `#ffffff` | Background of the whole application                | -                 |
| `--color-ink`            | `#1c1d1f` | Main text, icons, primary action, focus            | 16.9:1            |
| `--color-ink-hover`      | `#34363a` | Primary action hover                               | 12.1:1            |
| `--color-text-secondary` | `#565a60` | Labels, descriptions, supporting text              | 6.9:1             |
| `--color-text-muted`     | `#696d74` | Timestamps, axes, placeholder                      | 5.2:1             |
| `--color-border-control` | `#868a91` | Border of inputs, checkboxes and secondary buttons | 3.5:1             |
| `--color-border`         | `#e3e5e8` | Dividers and panel outlines                        | decorative        |
| `--color-surface`        | `#f7f8f9` | Row hover, table header                            | -                 |
| `--color-surface-strong` | `#f0f1f3` | Skeleton, selected item, meter track               | -                 |

- The page background is always `#ffffff`. The light grays mark states and small regions, never the whole page.
- `#000000` is not used. The darkest point is `#1c1d1f`.
- `--color-border` is too light to be the only boundary of a control; that is what `--color-border-control` is for.

### 2.2 Energy sources

The color belongs to the entity. Solar has the same color on every screen, even when a filter hides the other series.

| Token             | Value     | Entity           | Icon (Lucide)  |
| ----------------- | --------- | ---------------- | -------------- |
| `--color-solar`   | `#b97700` | Solar generation | `sun`          |
| `--color-battery` | `#0d9488` | Battery          | `battery`      |
| `--color-grid`    | `#4a5fe0` | Power grid       | `utility-pole` |
| `--color-load`    | `#1c1d1f` | Consumption      | `plug`         |

Consumption uses the brand ink because it is the reference the other sources are compared with.

- These colors apply to lines, bars, areas and icons. Values and labels stay in ink or gray, with the colored mark beside them.
- Never use these colors in buttons, links or alerts.
- Battery and grid look similar in a rare type of color blindness (tritanopia). For this reason, always pair the color with a direct label or a legend.

### 2.3 Status

| Token              | Value     | Background | Use                                 | Icon             |
| ------------------ | --------- | ---------- | ----------------------------------- | ---------------- |
| `--color-warning`  | `#a84300` | `#fdf4ec`  | Warning: needs monitoring           | `triangle-alert` |
| `--color-critical` | `#b42318` | `#fdf1f0`  | Critical, error, destructive action | `octagon-alert`  |

- Information, success and normal operation use ink, with an icon and text. There is no success green or information blue.
- Status always combines **icon, text and color**. Never color alone.

## 3. Typography

Single typeface: [Inter](https://fonts.google.com/specimen/Inter), weights 400, 500 and 600. In Next.js, load it with `next/font/google`; on desktop and mobile, bundle the font with the app.

| Style        | Size / line height | Weight | Tracking | Use                                    |
| ------------ | ------------------ | ------ | -------- | -------------------------------------- |
| `main-title` | 32–48 / 1.1        | 600    | -0.02em  | Main metric or page title, one at most |
| `display`    | 40 / 44            | 600    | -0.02em  | Main metric or page title, one at most |
| `metric`     | 28 / 32            | 600    | -0.02em  | Other metrics                          |
| `title`      | 24 / 32            | 600    | -0.015em | Page title                             |
| `heading`    | 16 / 24            | 600    | -0.005em | Section or panel title                 |
| `body`       | 14 / 20            | 400    | 0        | Default text, tables, inputs           |
| `label`      | 14 / 20            | 500    | 0        | Buttons, navigation, field labels      |
| `caption`    | 12 / 16            | 400    | 0        | Units, timestamps, axes                |

- 12 px is the minimum size.
- On touch screens, inputs use 16 px, so that iOS does not zoom in.
- Numbers that change or align in columns use `font-variant-numeric: tabular-nums`, so the layout does not shift with every reading.
- IDs and codes also use Inter, with `tabular-nums` and a copy button.
- Titles in sentence case ("Estado da bateria", battery status). No all caps in labels.
- Running text has at most 70 characters per line.

## 4. Space, shape and depth

**Spacing**, on a base of 4: `4, 8, 12, 16, 24, 32, 48, 64`.

- Inside a component: 8 to 12.
- Between related items: 16.
- Between sections: 32 to 48.

**Radius:** 6 px on controls, 10 px on panels, modals and menus. Full circle only on avatars, switches and status dots.

**Border:** 1 px.

**Shadow:** only on what floats above the page (menu, tooltip, modal): `0 8px 24px rgb(28 29 31 / 0.12)`. Panels on the page have no shadow.

**No glass:** no glassmorphism or liquid glass. Surfaces are opaque: no `backdrop-filter`, translucent blurred backgrounds, shine, reflection or refraction. The only transparency is the dimmed backdrop behind a modal, without blur.

**Scrollbar:** 10 px, track in `surface-strong` and thumb in `border-control`, which changes to `text-secondary` on hover.

**Icons:** [Lucide](https://lucide.dev), 16 px next to text and 20 px in navigation, 1.5 px stroke, in the color of the adjacent text. No emoji in the interface.

## 5. Layout

| Range   | Width           | Navigation                                         | Content                                |
| ------- | --------------- | -------------------------------------------------- | -------------------------------------- |
| Compact | up to 767 px    | Bottom bar with 4 destinations and "Mais" (More)   | 1 column, 16 margin                    |
| Medium  | 768 to 1199 px  | Collapsed sidebar, icons only with tooltips, 64 px | Up to 2 columns, 24 margin             |
| Wide    | 1200 px or more | Open sidebar, 240 px                               | 12 columns, 32 margin, 1440 px maximum |

A 48 px header with the product name sits above every page. From 768 px up, it stays at the top while scrolling.

The sidebar is white, separated by a border. The organization and site selector sits at the top of it; on compact screens, at the top of the page.

The 11 pages are grouped as follows:

| Group                 | Name in the interface | Name in the planning document |
| --------------------- | --------------------- | ----------------------------- |
| Operação (Operations) | Visão geral           | Overview                      |
| Operação (Operations) | Alertas e incidentes  | Alerts & Incidents            |
| Operação (Operations) | Planos de energia     | Energy Plans                  |
| Energia (Energy)      | Geração solar         | Solar Generation              |
| Energia (Energy)      | Bateria               | Battery Management            |
| Energia (Energy)      | Consumo               | Energy Consumption            |
| Energia (Energy)      | Rede elétrica         | Grid Monitoring               |
| Energia (Energy)      | Histórico             | Historical Analytics          |
| Sistema (System)      | Equipamentos          | Device Management             |
| Sistema (System)      | Saúde do sistema      | System Health                 |
| Sistema (System)      | Organização           | Organization Settings         |

Bottom bar on compact screens: Visão geral (Overview), Bateria (Battery), Alertas (Alerts) and Planos (Plans).

**Structure of every page**, in this order:

1. Title, with the main action on the right.
2. Context line: period, time zone and data freshness.
3. The main answer of the screen.
4. The details: charts, tables and history.

Each screen answers one question. The Overview, for example, answers "where is the energy coming from now, and is anything wrong?". That is why it starts with the energy flow and the open alerts, not with a grid of identical cards.

## 6. Components

Control height: 36 px with a mouse, 44 px on touch. Every interactive element has default, hover, focus, pressed and disabled states.

### Buttons

| Variant     | Appearance                               | Use                               |
| ----------- | ---------------------------------------- | --------------------------------- |
| Primary     | Ink background, white text               | Main action, one per region       |
| Secondary   | White background, control border         | Alternative actions               |
| Subtle      | No border, `surface` background on hover | Actions in tables and bars        |
| Destructive | Critical background, white text          | Confirming an irreversible action |

The text says what will happen: "Aprovar plano" (Approve plan), not "Confirmar" (Confirm). While submitting, the button keeps its width, replaces the text with a spinner and blocks further clicks.

### Fields

The label is always visible above the field; a placeholder does not replace a label. The unit goes inside the field, on the right (`kW`, `%`). The error appears below, with an icon, and says how to fix it: "Informe um SOC entre 10% e 95%" (Enter an SOC between 10% and 95%).

### Metric

Label, value with unit and, when useful, a comparison or freshness. The unit is smaller and in secondary gray. Related metrics share a single strip separated by dividers, instead of one card each.

```text
Geração solar
4,82 kW
12% acima da previsão
```

In English: solar generation, 4.82 kW, 12% above forecast.

### Energy flow

Aton's signature component. Solar, battery, grid and consumption have fixed positions, connected by lines in the color of the source.

- The line thickness indicates power; the arrow indicates direction.
- The value in kW is always visible next to the line.
- With no flow, the line is thin and gray. With no data, it is dashed, with "Sem dados" (No data).
- There are no particles or continuous animation.
- An equivalent text list is available to screen readers.

### Battery

Horizontal bar with the SOC filled in `battery` and marks at the configured minimum and maximum limits. Beside it: percentage, state ("Carregando a 2,1 kW", charging at 2.1 kW) and SOH. Outside the limits, the alert appears with an icon and text; the bar does not change color.

### Tables

Text on the left and numbers on the right, with the unit in the header. 44 px rows, with horizontal dividers only and no zebra striping. The header stays fixed while scrolling. On compact screens, each row becomes a list item with the 2 or 3 essential fields.

### Alerts and incidents

Each item shows severity, what happened, where, how long ago and the next action. They are sorted by severity and then by time.

| Severity      | Appearance                                    |
| ------------- | --------------------------------------------- |
| Informational | `info` icon in ink, no background             |
| Warning       | Icon and label in `warning`, light background |
| Critical      | Label filled with `critical`, white text      |

The state (open, acknowledged, resolved) is written as text, separate from the severity. A critical alert stays visible until it is acknowledged; it does not appear only in a toast.

### Energy plans

States: proposed, approved, expired and canceled, in neutral labels. Every plan shows the reason for the decision, the estimated cost and the comparison with the baseline strategy. The screen states that it is a **simulated recommendation**.

## 7. Data state

Applies to every metric, chart and piece of equipment.

| State       | Appearance                                         | Text                                                                  |
| ----------- | -------------------------------------------------- | --------------------------------------------------------------------- |
| Current     | Value in ink                                       | "Atualizado há 3 s" (Updated 3 s ago)                                 |
| Delayed     | Value in secondary gray, `clock` icon in `warning` | "Última leitura há 12 min" (Last reading 12 min ago)                  |
| Unavailable | Dash in place of the value                         | "Sem comunicação desde 14:02" (No communication since 14:02)          |
| Invalid     | Dash and `triangle-alert` icon                     | "Leitura descartada: fora da faixa" (Reading discarded: out of range) |
| Forecast    | Dashed line in charts                              | "Previsão" (Forecast)                                                 |
| Simulated   | Neutral label at the top of the page               | "Dados simulados" (Simulated data)                                    |

The threshold between current and delayed comes from the equipment configuration, not from the interface.

**Screen states**

- **Loading:** skeleton or spinner, never text. See below.
- **Empty:** say why it is empty and offer the next action.
- **Error:** say what failed and offer "Tentar novamente" (Try again). A failure in one panel does not bring down the page.
- **Connection lost:** strip at the top with the time of the last update. The values become delayed.
- **No permission:** say which access is missing and who can grant it.

**Loading**

| Situation                                       | Indicator                                                     |
| ----------------------------------------------- | ------------------------------------------------------------- |
| Opening a page or panel that has no content yet | Skeleton in the shape of the content                          |
| Submitting a form or running an action          | Spinner inside the button that was used                       |
| Changing the period or filter, or paginating    | Spinner in the control that was used; the previous data stays |
| Automatic or real-time refresh                  | None                                                          |

- **No on-screen text indicates loading**, such as "Carregando..." (Loading) or "Aguarde" (Please wait). For screen readers, the skeleton has an `aria-label` and the button uses `aria-busy`.
- Skeleton and spinner never appear together in the same region, and there is no full-page spinner.
- The skeleton uses opaque `surface-strong` blocks with the dimensions of the final content, so the screen does not jump. No shine sweeping across it.
- The spinner is the `loader-circle` icon, 16 px, in the color of the text it replaces.
- "Carregando" (Charging) as a battery state is data and stays as text.

## 8. Charts

| Question                                   | Form                                             |
| ------------------------------------------ | ------------------------------------------------ |
| How did power vary?                        | Line                                             |
| How much energy per hour or day?           | Bars                                             |
| Where did the energy come from?            | Stacked bars                                     |
| Did the actual values follow the forecast? | Solid and dashed lines, with an uncertainty band |
| Which strategy costs less?                 | Horizontal bars with direct values               |

- 2 px lines. Horizontal grid in `--color-border`; no vertical grid.
- **One Y axis per chart.** Power (kW) and SOC (%) go in two charts aligned on the same time axis.
- Bars start at zero.
- A missing reading is a break in the line. Do not connect the points.
- Up to 4 series, with direct labels. From 2 series on, include a legend.
- Tooltip with a vertical line, time, time zone, values and units; also accessible by keyboard.
- Every chart offers a table view.
- Series that are not energy sources (latency, consumer lag) use ink. To compare percentiles, use ink, `#565a60` and `#868a91`, with direct labels.
- Heat maps use a single color, from light to dark.

## 9. Numbers and text

- **The interface is in Brazilian Portuguese** (`lang="pt-BR"`), including errors, accessibility text and notifications. Code, events and API routes stay in English.
- Always use the same term: instalação (_site_), equipamento (_asset_, _device_), previsão (_forecast_), plano de energia (_energy plan_).
- Keep the acronyms SOC and SOH. At the first occurrence on the screen, explain them: "Estado de carga (SOC)" (state of charge) and "Estado de saúde (SOH)" (state of health).
- In Saúde do sistema (System Health), technical terms without an established translation stay in English: _consumer lag_, _throughput_, p95.
- **Power is kW; energy is kWh.** Never use one in place of the other.
- Space between value and unit (`4,82 kW`), except for `%` (`78,5%`).
- Format with `Intl.NumberFormat('pt-BR')`: decimal comma, period as the thousands separator.
- Decimal places: power and energy 2, SOC and SOH 1, temperature 1, voltage 1.
- **Direction in words, not signs:** "Importando 1,20 kW" (Importing), "Descarregando 0,64 kW" (Discharging). In charts with negative values, the axis names both sides.
- Times in the **site's** time zone, with the time zone visible: `14:02 (BRT)`.
- Relative time up to 24 hours; after that, date and time. The exact time goes in the tooltip.
- Direct, specific tone. "Bateria 02 sem comunicação há 12 min" (Battery 02 has not communicated for 12 min), not "Ops, algo deu errado" (Oops, something went wrong).

## 10. Motion

- Hover and focus: 120 ms. Menus and modals: 180 ms, `ease-out`.
- **What appears and disappears stays in the page, invisible.** Modals, menus and tooltips use `opacity: 0` and `pointer-events: none` instead of `display: none`, with an opacity `transition` to fade in and out. The `fade` class in the global CSS does this.
- Invisible also means inaccessible: the same class applies `visibility: hidden` at the end of the transition, so the element neither receives focus nor is read by screen readers.
- `display: none` still applies to what changes with the screen width, such as the side navigation and the bottom bar.
- Real-time values change without animation or flashing.
- Only loading has continuous animation: the spinner turns in 800 ms and the skeleton pulses in 1600 ms.
- With `prefers-reduced-motion`, remove transitions and animations; skeleton and spinner stay still.

## 11. Accessibility

Target: WCAG 2.2 AA.

- Minimum contrast of 4.5:1 for text and 3:1 for controls and chart marks.
- Focus always visible: a 2 px ink outline, offset 2 px from the element.
- Everything works by keyboard, in visual order. Modals trap focus and return it.
- 44 px touch targets.
- Icon-only buttons have an accessible name and a tooltip.
- New critical alerts are announced through `aria-live`; real-time readings are not.
- The interface works at 200% zoom.

## 12. Platforms

|             | Web                                         | Desktop (Tauri)                | Mobile (React Native)          |
| ----------- | ------------------------------------------- | ------------------------------ | ------------------------------ |
| Scope       | Full                                        | Full                           | Site, battery and alerts       |
| Same on all | Colors, typeface, icons, terms, data states | ←                              | ←                              |
| Adapts      | -                                           | Title bar and system shortcuts | Native navigation and gestures |

## 13. Tokens

Source of truth for the code. Components use tokens, never loose values. They live in the global CSS of `apps/web`, in Tailwind's `@theme`, which generates the classes (`bg-ink`, `rounded-control`); extract them to a shared package when the mobile app needs it.

```css
/* All Tailwind tokens are emitted in the CSS, because the CSS Modules use them too. */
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

    /* --font-inter is defined by next/font */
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
    /* No weight: it uses that of the surrounding text. */
    --text-caption: 12px;
    --text-caption--line-height: 16px;

    /* gap-2 is 8px: the same scale as --space-2. */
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

    /* For the CSS Modules, until the migration is finished. */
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

## 14. Review checklist

- [ ] White background, ink text and Inter only.
- [ ] No color, spacing or radius outside the tokens.
- [ ] Color used only for an energy source or a problem, always with text.
- [ ] At most one primary action per region.
- [ ] Every number with a unit; every reading with its freshness.
- [ ] Period and time zone visible.
- [ ] Delayed, unavailable, empty, loading and error states implemented.
- [ ] Loading uses a skeleton or spinner, with no text.
- [ ] No glass effects: opaque surfaces, no blur.
- [ ] Keyboard navigation and visible focus tested.
- [ ] Checked at 375, 768 and 1440 px.

## 15. Open decisions

- **Dark theme:** out of scope. If it is added, it will have its own tested values, not an automatic inversion.
- **Logo:** until there is a symbol, use the name in Inter 600, in the ink color.

by caiothedev<br />
#design
