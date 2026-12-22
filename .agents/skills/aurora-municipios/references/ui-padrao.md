# UI/UX e Frontend — Aurora Municípios

Antes de alterar telas, cards, mapas ou tabelas, consulte `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md`.

## 1. Stack, Tipografia, Ícones e Tokens Ativos
- **Stack:** Go `html/template` (`templates/*.html`, `base.html` como shell SPA) + JS modular (`www/js/*.js`) + CSS estático (`www/style.css`, `www/css/core.css`), Tailwind CDN + Bootstrap 5.3.2 (sem pipeline Node/Tailwind CLI), ECharts 5.5.0 e MapLibre GL 3.6.2.
- **Fonte:** `'Jost', sans-serif` (global via `www/css/core.css`).
- **Ícones:** use apenas **Font Awesome 6.4.0 (`fas fa-*`)**. Embora `.material-symbols-outlined` exista em `core.css`, não há uso ativo nos templates/JS atuais. Prefira nomes canônicos FA6 (em vez dos aliases antigos): `fa-shield-halved` (`fa-shield-alt`), `fa-heart-pulse` (`fa-heartbeat`), `fa-scale-balanced` (`fa-balance-scale`), `fa-hand-holding-dollar` (`fa-hand-holding-usd`), `fa-droplet` (`fa-glass-water`), `fa-arrow-up-right-from-square` (`fa-external-link-alt`).
- **Paleta oficial (`www/css/core.css`):**
  - `--aurora-orange`: `#ff5a26` (hover `#e04010`, dark `#c2410c`)
  - `--aurora-amber`: `#f59e0b`
  - `--aurora-navy`: `#0c2854` / `--azul-escuro`: `#0C2856`
  - `--aurora-dark`: `#1c1917`
  - `--aurora-creme`: `#fbf7e8`
  - `--aurora-bg`: `#f7f4f2` (fundo geral `#F8FAFC`)
- **Scrollspy sticky:** `Regiões` (`#rd_scrollspy_nav`), `UFs` (`#ufs_scrollspy_nav`) e `Gastos Estaduais` (`#gastos_scrollspy_nav`), indicador à esquerda (`REGIÃO:` / `UF:` / `RECORTE:`) e links com offset `-64px` em `.aurora-content-area`.

## 2. Componentes Canônicos (`www/css/core.css`)

| Componente | Classe / Padrão | Regras |
| :--- | :--- | :--- |
| **Banner Bento** | `.aurora-bento-narrative` + `.aurora-bento-highlights` | 2 cards (`8 + 4` cols): narrativa à esquerda + 4 destaques em creme à direita (sem faixa laranja saturada). |
| **Card de Navegação** | Tailwind inline (`rounded-3xl border-slate-200 p-5`) | Ícone colorido no topo, badge de categoria, título, texto curto e botão full-width. |
| **KPI Card (5 linhas)** | `.aurora-kpi-card` / `.kpi-modern-card` + `.kpi-compact` | L1 nome + ícone; L2 valor; L3 `.aurora-kpi-subtitle`; L4 `.aurora-kpi-footer` (anterior/variação); L5 `.aurora-kpi-actions` (2 badges `BR/PE` + polaridade `↑/↓/↔` + botões `i`/`→`). **Máx. 4/linha (`lg:grid-cols-4`).** |
| **Info Card** | `.aurora-info-card` | Cabeçalho (`01 · Dimensão` + ícone), métrica âncora, mini-tabela e `<details>Ver diagnóstico completo</details>`. **Máx. 3/linha (`lg:grid-cols-3`).** |
| **Combo Card** | `.aurora-combo-card` + `.aurora-combo-subkpi*` | Tag, badge de variação trienal, título CNAE e grid `2x2` de sub-KPIs. **Máx. 3/linha (`lg:grid-cols-3`).** |

- **Info Cards (`UFs`):** scroll apenas no cabeçalho; usar `event.stopPropagation()` no `<details>`.
- **KPIs legados:** `.kpi-modern-body:has(> .kpi-modern-icon)` preserva layout horizontal.
- **Aba `Programas`:** mantida desabilitada via `d-none` (`data-feature="programas"`) e `window.AURORA_ENABLE_PROGRAMAS = true` em `www/js/app.js`.

## 3. Linguagem Institucional na UI
- Não exponha em textos, badges, tooltips, filtros ou alertas: `Gold`, `Parquet`, `DuckDB`, `ETL`, `Handover`, `padrão CONDEPE`, `CONDEPE-FIDEM`, `CONDEPE`. Use termos de domínio/fonte oficial (ex.: `Censo 2022`, `Base Oficial`, `SIH/SUS`, `REGIC/IBGE`).
- **Gastos Estaduais:** não exponha `subação`/`subações`, colunas internas (`is_credor_municipal`, `is_regionalizado`), `Mapa Coroplético` nem `e-Fisco + RFB`. Mantenha visível a Nota de Escopo / Metodológica (escopo oficial definido em `backend-go.md`).
- **Identidade visual vs. texto de UI:** preserve o gradiente original dos banners do *Início* e do comparativo municipal e mantenha as marcas no cabeçalho na ordem **CONDEPE, SEPLAG e Governo de Pernambuco** (desktop e celular). A proibição do termo `CONDEPE` aplica-se apenas a textos/rótulos de interface, não à assinatura gráfica.
- **Colunas proibidas em Gastos Estaduais:** inclua `chave_convenio` junto de `is_credor_municipal` e `is_regionalizado`.

## 4. DataTables e CSV (`pt-BR`)
- Células formatadas em DataTables (`R$`, mês, códigos): preencher `data-order` numérico.
- Exportações CSV para Excel em português (ex.: `exportarDetalhamentoCSVGastos` em `www/js/gastos_estaduais.js`): BOM UTF-8 (`\uFEFF`), delimitador `;` e números com `toLocaleString('pt-BR')`.

## 5. Armadilhas de JS e MapLibre
- **Parsing DuckDB/pt-BR:** valores podem chegar como string com vírgula decimal ou `'NaN'` (ver `regic_pe_main.parquet` em `backend-go.md`). Filtre valores válidos e use `d.ibge6 || d.ibge6_clean` quando aplicável.
- **MapLibre (`www/js/regioes.js`):** `mananciais_pernambuco.geojson` é `Point` (exige layer `circle`, não `fill`/`line`); `toggleCamadaTerritorialRegioes` deve aguardar `mapa.once('idle', ...)` quando `!mapa.isStyleLoaded()`.
- **`bootstrap-select`:** em `<select multiple>` populados via JS, use classe própria (ex.: `gastos-multi-select`) em vez de `selectpicker` no HTML para evitar auto-init duplicado; não use `data-container="body"` dentro de `.aurora-content-area` e defina `z-index` acima de `1020`.