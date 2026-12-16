# Contexto Técnico de UI/UX — Aurora Municípios

## 1. Arquitetura e Estrutura
- **Tipografia e Ícones:** Fonte global `'Jost', sans-serif` via `www/css/core.css`; ícones com `Material Symbols Outlined` e FontAwesome (`fas`).
- **Paleta Oficial (`www/css/core.css`):** `--aurora-orange` (`#ff5a26`, hover `#e04010`, dark `#c2410c`), `--aurora-amber` (`#f59e0b`), `--aurora-navy` (`#0c2854` / `#0C2856`), `--aurora-creme` (`#fbf7e8`), `--aurora-bg` (`#f7f4f2`) e fundo geral `#F8FAFC`.
- **Arquitetura Front-end:** Go `html/template` (`templates/*.html`) + JS modular (`www/js/*.js`) + CSS estático (`www/style.css`, `www/css/core.css`), sem pipeline Node/Tailwind CLI.
- **Navegação e Abas:** Abas client-side via `.tab-pane` / `.tab-pane.active`. Em `templates/base.html`, `Programas` está desabilitada via `d-none` (`data-feature="programas"`) e bloqueada em `www/js/app.js` (`window.AURORA_ENABLE_PROGRAMAS = false`).
- **Scrollspy e Barras Sticky:** **Regiões** (`#rd_scrollspy_nav`), **UFs** (`#ufs_scrollspy_nav`) e **Gastos Estaduais** (`#gastos_scrollspy_nav`) usam barra sticky com indicador à esquerda (`REGIÃO:` / `UF:` / `RECORTE:`) e links de seção com offset `-64px` em `.aurora-content-area`.
- **Aba `Mapas` (Estúdio Cartográfico em Tela Cheia — `templates/mapas.html`, `www/js/mapas.js`, `www/css/mapas.css`, `www/js/redes.js`):** concentra a exploração espacial interativa de Pernambuco (4 modos em grade 2×2 com sidebar colapsável: `Geral` com 13 regionalizações, `Indicadores`, `Desenvolvimento Regional`, `Redes` com conexões REGIC e 6 lentes incluindo `Fluxos OD` REGIC + Saúde SUS/SIH + Temáticas + CNPJ + Gestão; painel de **Ranking** `#mapas_ranking_panel` para Indicadores, Redes, RDs e UFs; filtro por RD ou recorte customizado via `abrirAbaMapasComRecorte`; e drawer municipal) e o comparativo nacional (`Brasil (UFs)`).
- **Aba `Regiões` (`templates/regioes.html`, `www/js/regioes.js`, `www/js/redes_subaba.js`):** organizada em 3 subabas (`Diagnóstico`, `Comparativo Regional`, `Redes & Aderência`). Na Subaba 1, exibe os KPIs regionais, o *Resumo Executivo Integrado* (6 cards) e *Desenvolvimento Regional* (`#sec_desenvolvimento_regional`); as seções `#sec_cluster0` e `#sec_matriz_rd` foram removidas.
- **Aba `UFs` (`templates/ufs.html`, `www/js/ufs.js`):** organizada em 2 subabas (`Painel da UF` e `Comparativo` lado a lado para até 3 UFs pelos 5 eixos).
- **Mapas em `Gastos Estaduais`:** `.ficha-mapa-multi-wrapper` (`390px`–`410px`) no mapa municipal (`#gastos_mapa_pe`).

## 2. Decisões e Armadilhas Resolvidas
- **Desabilitação Reversível de `Programas`:** Ocultada nos 3 pontos de entrada (`base.html` e `landing.html` com `d-none` + `data-feature="programas"`) e redirecionada para `inicio` em `mudarAbaAurora` quando `AURORA_ENABLE_PROGRAMAS === false`; `tematicas.html`, `programa.js` e a seção interna `Programas & Obras` de `Municípios` permanecem intactos.
- **Remoção de Badges de Fonte:** Removido o badge `"Fonte: Bases Oficiais (...)"` do cabeçalho de `templates/regioes.html` e `templates/ufs.html`.
- **CSS `:has()` para KPIs Legados:** `.kpi-modern-body:has(> .kpi-modern-icon)` em `core.css` mantém compatibilidade horizontal com cards legados sem quebrar o padrão vertical de 5 linhas.
- **Isolamento de Cliques em Info Cards (`UFs`):** Scroll para seção colocado apenas no cabeçalho do card e `event.stopPropagation()` aplicado no `<details>` para não disparar scroll ao expandir diagnóstico.
- **Limites de Grid Padronizados:** Máximo de **3 cards/linha** para Info Cards e Combo Cards (`lg:grid-cols-3`), e máximo de **4 cards/linha** para KPI Cards (`lg:grid-cols-4`).
- **Linguagem Institucional na UI:** Proibido expor jargão técnico interno de pipeline/armazenamento (`Gold`, `Parquet`, `DuckDB`, `ETL`, `Handover`) em textos, badges ou alertas visíveis ao usuário final; usar termos de domínio ou fonte oficial (`Censo 2022`, `Base Oficial`, etc.).

## 3. Pendências Atuais
- **Exceção `templates/landing.html`:** Os 4 KPIs (`Grandes Números de Pernambuco`) e os Cards de Navegação usam classes Tailwind inline no HTML; extrair `.aurora-nav-card` no `core.css` apenas se houver reuso fora da tela inicial.
- **Exceção `templates/tematicas.html`:** Aba `Programas` desabilitada; caso seja reativada no futuro (`AURORA_ENABLE_PROGRAMAS = true`), auditar os `.aurora-kpi-card` internos para confirmar aderência às 5 linhas.
- **Validação no servidor:** Rebuild da imagem Docker com a `main` atualizada (`c09093a`); nenhum arquivo de dados em `data/` foi alterado.

## 4. Interface, Layout e Regras Visuais (Padronização de Componentes)

| Componente | Classe / Padrão CSS (`core.css`) | Regras de Layout e Uso | Onde Aplicado |
| :--- | :--- | :--- | :--- |
| **Banner Bento** | `.aurora-bento-narrative` + `.aurora-bento-highlights` | 2 cards (`8 + 4` cols): narrativa à esquerda + 4 destaques em creme à direita (sem faixa laranja saturada). | `Regiões`, `UFs`, `Municípios` |
| **Card de Navegação** | Tailwind inline (`rounded-3xl border-slate-200 p-5`) | Ícone colorido no topo, badge de categoria, título, texto curto e botão *outline/primary* full-width. | `Início` (`landing.html`) |
| **KPI Card (5 linhas)** | `.aurora-kpi-card` / `.kpi-modern-card` + `.kpi-compact` | **L1:** Nome + ícone; **L2:** Valor; **L3:** `.aurora-kpi-subtitle`; **L4:** `.aurora-kpi-footer` (divisor + anterior/variação); **L5:** `.aurora-kpi-actions` (2 badges `BR/PE` + polaridade `↑/↓/↔` e 2 botões `i`/`→`). Máx. 4/linha. | `Regiões`, `UFs`, `Municípios` |
| **Info Card** | `.aurora-info-card` | Cabeçalho (`01 · Dimensão` + ícone), métrica âncora, mini-tabela chave-valor e `<details>Ver diagnóstico completo</details>`. Máx. 3/linha. | `Regiões`, `UFs`, `Municípios` |
| **Combo Card** | `.aurora-combo-card` + `.aurora-combo-subkpi*` | Tag de destaque, badge de variação trienal, título CNAE e grid `2x2` de sub-KPIs. Máx. 3/linha (`lg:grid-cols-3`). | `Municípios` (`ficha.js`/`ficha.html`) |
