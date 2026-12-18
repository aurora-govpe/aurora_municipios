# Plano de Implementação Fatiado — Aba "Gastos Estaduais"

> **Status:** Planejamento aprovado para revisão antes de qualquer alteração de código.  
> **Escopo:** Nova aba cliente-side **"Gastos Estaduais"** no Aurora Municípios (Go + DuckDB + HTML/Template + JS modular + ECharts + MapLibre), alimentada pelo Star Schema de Liquidações de Convênios do e-Fisco/PE.  
> **Diretrizes atendidas:** `AGENTS.md` (sem ETL no repo, sem paths absolutos hardcoded, validação via `go vet ./...` e `go test ./...`) e `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md` (100% padrão visual `.aurora-*`, `Jost`, pt-BR, máx. 4 KPIs/linha, máx. 3 Info/Combo cards/linha).

---

## 1. Arquitetura de Navegação, Filtros e Layout (Padrão Aurora)

### 1.1 Pontos de Entrada e Roteamento
- **Topbar (`templates/base.html`)**: novo item no dropdown `#btn_aurora_nav_dropdown` com ícone `fas fa-landmark` e rótulo **Gastos Estaduais** (`mudarAbaAurora('Gastos Estaduais', this)`).
- **Landing (`templates/landing.html`)**: opcionalmente na última fatia, incluir card de navegação (mesmo padrão `rounded-3xl border-slate-200 p-5`) levando para `#gastos-estaduais`.
- **Roteamento SPA (`www/js/app.js`)**:
  - Novo tab-pane `#aba_gastos_estaduais` (`templates/gastos_estaduais.html`, `{{ define "gastos_estaduais" }}`), slug `#gastos-estaduais`.
  - Lazy init via `window.moduloGastosIniciado` chamando `window.iniciarModuloGastosEstaduais()` + resize de instâncias ECharts e MapLibre ao reativar a aba.
- **Cabeçalho da Aba + Filtros no Topo (`#controles_gastos_estaduais`)**:
  - Mesmo padrão visual de `templates/regioes.html` e `templates/ufs.html` (pills `bg-orange-50/80` e `bg-slate-100 rounded-pill px-3 py-1`):
    1. **Ano de Referência** (`#gastos_f_ano`): padrão = último exercício disponível (ex.: `2026`), com lista dinâmica de todos os anos da base.
    2. **Modalidade de Aplicação** (`#gastos_f_modalidade`): `Todas (40, 41, 50, 70, 90)` ou seleção individual (`40`, `41`, `50`, `70`, `90`).
    3. **Unidade Gestora (`sg_ugc`)** (`#gastos_f_ug`): `Todas as UGs` ou UG específica (carregado dinamicamente).
    4. **Fonte de Recurso** (`#gastos_f_fonte`): `Todas as Fontes` ou fonte específica.
    5. **Botão `Salvar PDF`** (`window.print()`), seguindo o padrão de impressão paisagem A4 do `core.css`.
- **Barra Sticky de Guia / Scrollspy (`#gastos_scrollspy_nav`)**:
  - Sticky `top: 0; z-index: 1020`, indicador laranja à esquerda (`EXERCÍCIO: 2026 · TODAS AS MODALIDADES`) e links de seção com offset `-64px` em `.aurora-content-area`:
    1. `Panorama & Modalidades` (`#sec_gastos_panorama`)
    2. `Emendas & Fontes` (`#sec_gastos_fontes`)
    3. `Série Histórica` (`#sec_gastos_serie`)
    4. `Mapa Municipal` (`#sec_gastos_mapa`)
    5. `Sede do Credor (PE vs. Fora)` (`#sec_gastos_sede_credor`)
    6. `Detalhamento Analítico` (`#sec_gastos_tabela`)

---

## 2. Mapeamento Funcional: Referência Visual → Componentes `.aurora-*`

> A imagem de referência define **quais visões funcionais existem**, mas o visual segue **100% o Design System Aurora** (`core.css`, paleta `#ff5a26` / `#0c2854` / `#fbf7e8`, tipografia `Jost`, formatação pt-BR).

| Objeto na Referência / Requisito | Componente Aurora (`core.css`) | Regras de Grid e Adaptação Visual |
| :--- | :--- | :--- |
| **Banner Superior** (*Panorama Geral — Monitoramento de Convênios, Investimentos e Emendas* + Ano + Total de Subações) | **Banner Bento** (`.aurora-bento-narrative` + `.aurora-bento-highlights`) | Grid `8 + 4` cols: narrativa executiva dinâmica à esquerda + 4 destaques em creme à direita (`Ano de Referência`, `Total Liquidado`, `Subações/Convênios`, `Credores Únicos`). |
| **Resumo Macro (4 grandes números)** | **KPI Card 5 linhas** (`.aurora-kpi-card` + `.kpi-compact`) | Grid `lg:grid-cols-4` (**máx. 4/linha**): (1) Valor Total Liquidado (R$), (2) Total de Subações (`chave_convenio`), (3) Credores Atendidos (`id_credor`), (4) Municípios Alcançados (`is_credor_municipal = TRUE`), cada um com variação vs. ano anterior na L4 e ação `i`/`→` na L5. |
| **5 Cards de Modalidades (`40, 41, 50, 70, 90`)** *(na imagem aparecem 5 em linha, o que violaria nosso limite de grid)* | **Combo Card** (`.aurora-combo-card` + `.aurora-combo-subkpi*`) | Grid `grid-cols-1 md:grid-cols-2 lg:grid-cols-3` (**máx. 3/linha**, formando 2 linhas simétricas `3×2`): Mod. 40, Mod. 41, Mod. 50, Mod. 70, Mod. 90 + **6º card "Consolidado Transferências (40+41+50+70)"**. Cada card exibe tag da modalidade, badge `% do total`, barra proporcional, e grid `2×2` de sub-KPIs (`Subações`, `Valor Liquidado`, `Credores`, `Ticket Médio`). Clique no card filtra a modalidade! |
| **Participação das Emendas Parlamentares (Mod. 40, 41, 50 e 70)** + **Modalidade 90 — Fontes Externas & Governo Federal** | **Info Card** (`.aurora-info-card`) | Grid `grid-cols-1 lg:grid-cols-2` (**respeita máx. 3/linha**): Card 1 = Emendas Parlamentares (concentração %, subações de emendas vs. universo, barra de progresso, `<details>` com abertura por modalidade); Card 2 = Mod. 90 por Macro-Fonte (`Captação / Operações de Crédito`, `Transferências da União`, `Tesouro Estadual / Outras Fontes`, `<details>` com top fontes). |
| **Série Histórica por Modalidade de Despesa** (toggle `# Subações` / `R$ Liquidado`, linhas com legenda interativa) | Container padrão (`bg-white rounded-2xl border border-slate-200 p-4`) + **ECharts** | Toggle pill `.btn-group` (`# Subações` \| `R$ Liquidado`) + seletor secundário (`Anual` \| `Mensal do Exercício`). Gráfico de linhas suaves com 5 séries clicáveis na legenda e tooltip pt-BR formatado. |
| **Mapa Coroplético Municipal** *(requisito de regionalização)* | `.ficha-mapa-multi-wrapper` (`390px`) + **MapLibre GL** + Painel Lateral (`8 + 4` cols) | Mapa dos 185 municípios (`is_credor_municipal = TRUE`, via `cod_ibge_municipio_repasse`). **Hover (tooltip):** total liquidado, quebra por modalidade e top 3 entes. **Clique no município:** preenche o painel lateral (`.aurora-info-card`) com (1) tabela completa por `modalidade_despesa_cod` e (2) abertura explícita **Prefeitura / Executivo vs. cada Fundo Municipal / Autarquia** (`pessoa_nm_razao_social` + `natureza_juridica`). |
| **Sede do Credor: Pernambuco vs. Fora de Pernambuco** *(requisito de bloco separado)* | **Info Cards** (`lg:grid-cols-3`) + **ECharts** (barras horizontais) | Considera **todos os credores** (sem filtrar `is_credor_municipal`), usando `uf_credor` e `municipio_credor` da dimensão: 3 Info Cards (`Sediados em PE`, `Fora de PE`, `Sem UF / Não Classificado` se houver) + 2 gráficos lado a lado (Top UFs fora de PE + Quebra PE vs. Fora por Modalidade) + Top Credores. |
| **Detalhamento Analítico (Drill-down)** | **DataTables** padrão `core.css` | Tabela pesquisável e ordenável com `chave_convenio`, `gpoacaocad_nm`, `gposubcad_nm`, `sg_ugc`, `fonterecur_nm`, `modalidade_despesa_cod`, `pessoa_nm_razao_social`, `uf_credor` e `valor_liquido_le_2`, com exportação CSV. |

---

## 3. Regras de Negócio e Integridade de Dados (Star Schema)

### 3.1 Prevenção de Duplicação N:N
- **Regra de ouro:** Um `chave_convenio` pode ter múltiplos credores e um credor pode participar de múltiplos convênios.
- **Totais financeiros e contagens distintas sem filtro de UG/Fonte/Mês:** consultar **exclusivamente** `v_efisco_bridge` (`efisco_bridge_convenio_credor.parquet`), realizando `LEFT JOIN v_efisco_dim_credor` apenas pela PK `id_credor` (relação N:1 garantida — nunca altera a soma).
  - Valor liquidado: `SUM(val_clean)`
  - Qtd. subações/convênios: `COUNT(DISTINCT chave_convenio)`
  - Qtd. credores: `COUNT(DISTINCT id_credor)`
- **Quando houver filtro de UG (`sg_ugc`), Fonte (`fonterecur_cd`), Série Mensal (`mes_liquidacao`) ou Drill-down analítico:** consultar `v_efisco_liquidacao` (`efisco_liquidacao_convenios.parquet`), sempre usando `COUNT(DISTINCT chave_convenio)` e `SUM(val_clean)` na granularidade da liquidação, sem fazer join N:N com a ponte.

### 3.2 Regionalização Municipal (Mapa Coroplético)
- Filtrar `is_credor_municipal = TRUE` e normalizar chave territorial:
  - `ibge6_repasse = SUBSTR(CAST(cod_ibge_municipio_repasse AS VARCHAR), 1, 6)` — compatível com `GeoJSONPE` / `GeoJSONFeaturesByIBGE6` já carregado em memória em `handlers/base.go`.
- **Classificação Prefeitura vs. Fundos Municipais / Autarquias** (no drill-down do município):
  - Cruzar `v_efisco_bridge.id_credor = v_efisco_dim_credor.id_credor`.
  - Classificar dinamicamente cada credor municipal em categoria legível a partir de `codigo_natureza_juridica` / `natureza_juridica` + padrão textual em `pessoa_nm_razao_social`:
    1. **Prefeitura / Executivo Municipal** (`codigo_natureza_juridica` de Poder Executivo Municipal / `PREFEITURA` ou `MUNICIPIO DE ...` sem ser fundo/autarquia).
    2. **Fundos Municipais** (`codigo_natureza_juridica` de Fundo Público ou `FUNDO MUNICIPAL` na razão social — mantendo o nome completo de cada fundo, ex.: *Fundo Municipal de Saúde*, *Fundo Municipal de Assistência Social*, *Fundo Municipal de Educação*).
    3. **Autarquias, Fundações e Outros Entes Municipais** (demais naturezas jurídicas municipais, ex.: autarquias, câmaras, consórcios/fundações municipais).
  - Exibir tanto o **subtotal por categoria** (quanto foi direto à Prefeitura vs. total em Fundos vs. Autarquias) quanto a **lista individual de cada credor/fundo** com valor R$, % do município e modalidades recebidas.

### 3.3 Sede do Credor — Pernambuco vs. Fora de Pernambuco
- Universo: **todos os credores** presentes no recorte de filtros ativos (independente de `is_credor_municipal` ou `natureza_juridica`).
- Regra de agrupamento via `v_efisco_dim_credor.uf_credor`:
  - `uf_credor_clean = 'PE'` → **Pernambuco (PE)** (com abertura por `municipio_credor` e Região de Desenvolvimento via `LEFT JOIN v_demografia` quando `cod_ibge_credor` for de PE).
  - `uf_credor_clean != 'PE'` e não nulo/vazio → **Fora de Pernambuco** (com abertura por `uf_credor` e `municipio_credor`).
  - Nulo/vazio → **Não Identificado** (exibido apenas se > 0, garantindo reconciliação exata de 100% do total liquidado).

### 3.4 Pontos de Validação de Schema na Fatia 1 (Antes de Codificar Regras Específicas)
1. **Emendas Parlamentares:** confirmar nos Parquets se existe coluna indicadora de emenda ou se a identificação ocorre por `gposubcad_nm` / `fonterecur_cd` / cruzamento com `v_emendas`. Caso não haja indicador direto nos 3 Parquets, exibir aviso técnico ou desacoplar o card de Emendas até definição do campo no ETL `aurora-etl`.
2. **Macro-grupos de Fonte na Modalidade 90:** validar os valores reais de `fonterecur_cd` e `fonterecur_nm` presentes em `efisco_liquidacao_convenios.parquet` para classificar *Captação de Recursos (Operações de Crédito)*, *Transferências Voluntárias da União* e *Tesouro Estadual / Outras Fontes* sem listas estáticas frágeis.

---

## 4. Estratégia de Backend Go, DuckDB e Performance

### 4.1 Carga dos 3 Parquets em `handlers/base.go`
- **Sem hardcoding de caminho absoluto** (`AGENTS.md` Regra 3): criar helper `resolveParquetPath(filename string) string` que verifica `os.Getenv("AURORA_PARQUET_DIR")` (quando definido) e faz fallback para `"data/parquet/<filename>"`.
- **Estratégia híbrida Tabela em RAM vs. View com Pushdown** (para não degradar memória nem tempo de boot):
  1. `v_efisco_bridge` (`efisco_bridge_convenio_credor.parquet`): **`CREATE TABLE`** em RAM (base agregada/ponte enxuta) com colunas derivadas `ano_clean`, `mod_clean`, `ibge6_repasse`, `val_clean` e índices em `(ano_clean, mod_clean)`, `(id_credor)` e `(ibge6_repasse)`.
  2. `v_efisco_dim_credor` (`efisco_dim_credor_convenios.parquet`): **`CREATE TABLE`** em RAM com colunas derivadas `uf_credor_clean`, `ibge6_credor` e índices em `(id_credor)` e `(uf_credor_clean)`.
  3. `v_efisco_liquidacao` (`efisco_liquidacao_convenios.parquet`): criar como **`CREATE VIEW`** sobre `read_parquet(...)` (ou `CREATE TABLE` se o arquivo for < ~50 MB após checagem na Fatia 1) para aproveitar *column pruning* e *predicate pushdown* nativos do DuckDB por `ano`, `modalidade_despesa_cod`, `sg_ugc` e `fonterecur_cd`, mantendo baixo consumo de RAM.
- **Resiliência:** se algum dos 3 arquivos não estiver presente em um ambiente de teste, logar aviso e retornar erro amigável JSON nos endpoints de Gastos Estaduais sem derrubar o servidor.

### 4.2 Cache em Memória e Contratos de API (`handlers/gastos_estaduais.go`)
- Registrar todas as rotas no grupo `registerRoutes` de `main.go` (ficando disponíveis em `/api/gastos-estaduais/*` e `/app/aurora_municipios/api/gastos-estaduais/*`).
- Cache em memória com `sync.RWMutex` (`cacheGastosData`, chaveada por `ano|modalidade|sg_ugc|fonte`) para respostas agregadas repetidas (padrão `handlers/regioes.go`).
- **Payload enxuto:** nunca reenviar GeoJSON nos endpoints de Gastos Estaduais; o frontend carrega `empresas_municipios_pe.geojson` uma única vez via `/data/geojson/empresas_municipios_pe.geojson` e injeta os valores por `ibge6`.

| Endpoint | Método | Parâmetros | Fonte DuckDB | Retorno Principal (snake_case) |
| :--- | :--- | :--- | :--- | :--- |
| `/gastos-estaduais/filtros` | `GET` | — | `v_efisco_bridge` + `v_efisco_liquidacao` | `anos`, `ano_padrao`, `modalidades`, `ugs`, `fontes`, `disponivel` |
| `/gastos-estaduais/resumo` | `POST` | `{ano, modalidade, sg_ugc, fonte}` | `v_efisco_bridge` (+ `v_efisco_liquidacao` p/ Mod. 90, mensal e filtros UG/Fonte) | `kpis`, `narrativa`, `modalidades[]`, `emendas`, `mod90_fontes`, `serie_anual[]`, `serie_mensal[]` |
| `/gastos-estaduais/mapa` | `POST` | `{ano, modalidade, sg_ugc, fonte}` | `v_efisco_bridge` + `v_efisco_dim_credor` (`is_credor_municipal = TRUE`) | `municipios[]` (`ibge6`, `municipio`, `valor_total`, `qtd_subacoes`, `qtd_credores`, `por_modalidade{}`, `top_entes[]`), `totais_mapa` |
| `/gastos-estaduais/municipio/:ibge6` | `GET` | `?ano=&modalidade=&sg_ugc=&fonte=` | `v_efisco_bridge` + `v_efisco_dim_credor` | `municipio`, `ibge6`, `valor_total`, `por_modalidade[]`, `resumo_categorias` (Prefeitura vs. Fundos vs. Autarquias), `credores[]` |
| `/gastos-estaduais/sede-credor` | `POST` | `{ano, modalidade, sg_ugc, fonte}` | `v_efisco_bridge` + `v_efisco_dim_credor` (todos os credores) | `resumo_pe_vs_fora`, `por_uf[]`, `por_modalidade_origem[]`, `top_municipios_pe[]`, `top_credores_pe[]`, `top_credores_fora[]` |
| `/gastos-estaduais/detalhamento` | `POST` | `{ano, modalidade, sg_ugc, fonte, busca, limite, offset}` | `v_efisco_liquidacao` + `v_efisco_dim_credor` | `total_registros`, `itens[]` (tabela analítica paginada/limitada com teto de segurança) |

---

## 5. Fatias Curtas e Ordenadas de Implementação

Cada fatia é independente, testável (`go vet ./...`, `go test ./...` e validação visual) e entrega valor incremental sem quebrar abas existentes:

### Fatia 1 — Carga DuckDB, Diagnóstico de Schema e Endpoint `/filtros`
- **Arquivos:** `handlers/base.go`, `handlers/gastos_estaduais.go` (novo), `main.go`.
- **Entregas:**
  - Helper de resolução de caminho Parquet via env `AURORA_PARQUET_DIR` + fallback `data/parquet`.
  - Carga de `v_efisco_bridge`, `v_efisco_dim_credor` e `v_efisco_liquidacao` + índices.
  - Validação real das colunas de Emendas e códigos de Fonte (Mod. 90) nos Parquets.
  - Endpoint `GET /gastos-estaduais/filtros` + testes unitários em `handlers/gastos_estaduais_test.go`.

### Fatia 2 — Endpoints de Resumo, Modalidades, Fontes e Séries (`/resumo`)
- **Arquivos:** `handlers/gastos_estaduais.go`, `handlers/gastos_estaduais_test.go`, `main.go`.
- **Entregas:**
  - Queries SQL livres de duplicação N:N para KPIs globais, 5 modalidades (`40, 41, 50, 70, 90`), bloco de Emendas (se aplicável), bloco Mod. 90 por macro-fonte, série anual (todos os anos) e série mensal (ano selecionado).
  - Cache em RAM (`sync.RWMutex`) por chave de filtro.
  - Testes unitários cobrindo reconciliação N:N (garantindo que soma das modalidades = total geral).

### Fatia 3 — Endpoints Territoriais e de Credores (`/mapa`, `/municipio/:ibge6`, `/sede-credor`, `/detalhamento`)
- **Arquivos:** `handlers/gastos_estaduais.go`, `handlers/gastos_estaduais_test.go`, `main.go`.
- **Entregas:**
  - Agregação municipal (`is_credor_municipal = TRUE`, chave `ibge6_repasse`) com quebra por modalidade e top entes.
  - Drill-down municipal classificando **Prefeitura/Executivo vs. cada Fundo Municipal / Autarquia**.
  - Bloco **Sede do Credor (PE vs. Fora de PE)** considerando 100% dos credores.
  - Endpoint de detalhamento analítico com limite seguro e busca.

### Fatia 4 — Shell da Aba, Filtros, Scrollspy, Banner Bento e Modalidades (Frontend)
- **Arquivos:** `templates/gastos_estaduais.html` (novo), `templates/base.html`, `www/js/gastos_estaduais.js` (novo), `www/js/app.js`, `www/css/gastos_estaduais.css` (opcional, apenas se precisar de ajuste fino, importado em `www/style.css`).
- **Entregas:**
  - Navegação da aba no dropdown da topbar, hash `#gastos-estaduais`, filtros no topo e barra sticky de scrollspy.
  - Renderização do Banner Bento, 4 KPI Cards (5 linhas), grid `3×2` de Combo Cards das modalidades (clicáveis para filtrar), Info Cards de Emendas & Mod. 90 e gráfico ECharts de Série Histórica (toggle `# Subações` / `R$ Liquidado` + Anual/Mensal).

### Fatia 5 — Mapa Coroplético Municipal Interativo + Painel Prefeitura vs. Fundos (Frontend)
- **Arquivos:** `templates/gastos_estaduais.html`, `www/js/gastos_estaduais.js`.
- **Entregas:**
  - Mapa MapLibre coroplético reutilizando `/data/geojson/empresas_municipios_pe.geojson`, paleta laranja/âmbar Aurora, legenda dinâmica de faixas e controle de busca/zoom.
  - Tooltip de hover com total liquidado, quebra por modalidade e top 3 entes.
  - Painel lateral ao clicar no município consumindo `GET /gastos-estaduais/municipio/:ibge6`, exibindo explicitamente (1) valores por modalidade e (2) abertura Prefeitura vs. cada Fundo Municipal / Autarquia.

### Fatia 6 — Bloco Sede do Credor (PE vs. Fora), Tabela Analítica e Polimento Final
- **Arquivos:** `templates/gastos_estaduais.html`, `www/js/gastos_estaduais.js`, `templates/landing.html` (card de navegação opcional), `.antigravity/knowledge/aurora_municipios_contexto_backend.md` e `aurora_municipios_contexto_ui_ux.md`.
- **Entregas:**
  - Bloco completo **Sede do Credor — PE vs. Fora de PE** (3 Info Cards + gráficos ECharts por UF e por modalidade + listas de top credores).
  - Tabela analítica DataTables com busca e exportação CSV.
  - Revisão de estados vazios (`renderizarEstadoVazioAurora`), alertas de erro (`mostrarAlertaAurora`), responsividade, impressão PDF (`@media print`), `go vet ./...` e `go test ./...`.
