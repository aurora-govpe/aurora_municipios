---
name: aurora-ui-padrao
description: >-
  Padrões de UI/UX, componentes CSS do core.css, linguagem institucional,
  tabelas DataTables, exportação CSV pt-BR e armadilhas de MapLibre/JS no
  projeto Aurora Municípios. Use ao criar ou alterar templates HTML, estilos CSS
  ou scripts JS do frontend em templates/ e www/.
---

# Padrão de UI/UX — Aurora Municípios

Antes de criar ou alterar telas, cards, mapas ou tabelas, consulte também
`.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md` para o estado atual
das abas e pendências abertas.

> **Referências detalhadas (carregar sob demanda):**
> - Tokens completos, paletas (`RD_PALETTE`, `MOD_META`, CAPAG), tipografia, sombras, gradientes e `@media print`: [brand-core.md](./references/brand-core.md)
> - Catálogo semântico de ícones `fas fa-*` por módulo, dimensão, ação e status: [inventario-icones.md](./references/inventario-icones.md)

## 1. Arquitetura, Tipografia e Paleta
- **Stack Front-end:** Go `html/template` (`templates/*.html`, `base.html` como shell SPA) + JS modular (`www/js/*.js`) + CSS estático (`www/style.css`, `www/css/core.css`), sem pipeline Node/Tailwind CLI.
- **Tipografia e Ícones:** `'Jost', sans-serif` via `www/css/core.css`; `Material Symbols Outlined` e FontAwesome (`fas`).
- **Paleta Oficial (`www/css/core.css`):**
  - `--aurora-orange`: `#ff5a26` (hover `#e04010`, dark `#c2410c`)
  - `--aurora-amber`: `#f59e0b`
  - `--aurora-navy`: `#0c2854` / `#0C2856`
  - `--aurora-creme`: `#fbf7e8`
  - `--aurora-bg`: `#f7f4f2` (fundo geral `#F8FAFC`)
- **Scrollspy Sticky:** **Regiões** (`#rd_scrollspy_nav`), **UFs** (`#ufs_scrollspy_nav`) e **Gastos Estaduais** (`#gastos_scrollspy_nav`) usam barra sticky com indicador à esquerda (`REGIÃO:` / `UF:` / `RECORTE:`) e links com offset `-64px` em `.aurora-content-area`.

## 2. Componentes Canônicos (`www/css/core.css`)
Reutilize os padrões fechados e respeite os limites de grid:

| Componente | Classe / Padrão CSS | Regras de Layout e Uso |
| :--- | :--- | :--- |
| **Banner Bento** | `.aurora-bento-narrative` + `.aurora-bento-highlights` | 2 cards (`8 + 4` cols): narrativa à esquerda + 4 destaques em creme à direita (sem faixa laranja saturada). |
| **Card de Navegação** | Tailwind inline (`rounded-3xl border-slate-200 p-5`) | Ícone colorido no topo, badge de categoria, título, texto curto e botão *outline/primary* full-width. |
| **KPI Card (5 linhas)** | `.aurora-kpi-card` / `.kpi-modern-card` + `.kpi-compact` | **L1:** Nome + ícone; **L2:** Valor; **L3:** `.aurora-kpi-subtitle`; **L4:** `.aurora-kpi-footer` (divisor + anterior/variação); **L5:** `.aurora-kpi-actions` (2 badges `BR/PE` + polaridade `↑/↓/↔` e 2 botões `i`/`→`). **Máx. 4/linha (`lg:grid-cols-4`).** |
| **Info Card** | `.aurora-info-card` | Cabeçalho (`01 · Dimensão` + ícone), métrica âncora, mini-tabela chave-valor e `<details>Ver diagnóstico completo</details>`. **Máx. 3/linha (`lg:grid-cols-3`).** |
| **Combo Card** | `.aurora-combo-card` + `.aurora-combo-subkpi*` | Tag de destaque, badge de variação trienal, título CNAE e grid `2x2` de sub-KPIs. **Máx. 3/linha (`lg:grid-cols-3`).** |

### Cuidados específicos de componentes
- **Info Cards (`UFs`):** aplicar scroll para seção apenas no cabeçalho do card e usar `event.stopPropagation()` no `<details>` para não disparar scroll ao expandir o diagnóstico.
- **KPIs Legados:** `.kpi-modern-body:has(> .kpi-modern-icon)` em `core.css` mantém compatibilidade horizontal sem quebrar o padrão vertical de 5 linhas.
- **Aba `Programas`:** mantida desabilitada via `d-none` (`data-feature="programas"`) e `window.AURORA_ENABLE_PROGRAMAS = false` em `www/js/app.js`.

## 3. Linguagem Institucional na UI
- **Nunca exponha** jargão técnico interno de pipeline, armazenamento ou metodologia interna em textos, badges, tooltips, opções de filtro ou alertas visíveis ao usuário final:
  - Termos proibidos: `Gold`, `Parquet`, `DuckDB`, `ETL`, `Handover`, `padrão CONDEPE`, `CONDEPE-FIDEM`, `CONDEPE`.
  - Use termos de domínio ou fonte oficial (ex.: `Censo 2022`, `Base Oficial`, `SIH/SUS`, `REGIC/IBGE`).
- **Gastos Estaduais:**
  - Não expor menções ou contagens de `subação` / `subações`, nem nomes internos de colunas/termos técnicos (`is_credor_municipal`, `is_regionalizado`, `Mapa Coroplético`, `e-Fisco + RFB`) na UI.
  - Manter visível a Nota de Escopo / Nota Metodológica: Modalidades `40`, `41`, `50`, `70` (incl. `71`) e `90`; Grupos de Despesa `3`, `4` e `5` (excluindo outros Poderes, encargos, fundo previdenciário e diárias/folha).

## 4. Tabelas DataTables e Exportações Excel (`pt-BR`)
- Em tabelas DataTables com células formatadas (moeda `R$`, mês, códigos), preencher `data-order` numérico na célula para garantir ordenação correta em todas as colunas.
- Em exportações CSV voltadas ao Excel em português (ex.: `exportarDetalhamentoCSVGastos` em `www/js/gastos_estaduais.js`):
  - Usar BOM UTF-8 (`\uFEFF`)
  - Delimitador `;`
  - Números formatados em `pt-BR` com vírgula decimal (`toLocaleString('pt-BR')`).

## 5. Armadilhas de JS e MapLibre
- **Parsing pt-BR / DuckDB:** valores vindos do DuckDB podem chegar como strings com vírgula decimal ou `'NaN'` (ex.: `indice_acessibilidade_from` em `regic_pe_main.parquet`). Filtrar apenas indicadores válidos e usar `d.ibge6 || d.ibge6_clean` quando aplicável.
- **Camadas GeoJSON no MapLibre (`www/js/regioes.js`):**
  - `mananciais_pernambuco.geojson` é do tipo `Point` (exige layer `circle`, não `fill` nem `line`).
  - `toggleCamadaTerritorialRegioes` deve aguardar `mapa.once('idle', ...)` quando `!mapa.isStyleLoaded()`.
- **Multi-select com `bootstrap-select`:** em `<select multiple>` populados dinamicamente via JS, usar classe própria (ex.: `gastos-multi-select`) em vez de `selectpicker` no HTML para evitar auto-init duplicado; **não** usar `data-container="body"` dentro de `.aurora-content-area` e definir `z-index` acima da barra sticky (`1020`).
