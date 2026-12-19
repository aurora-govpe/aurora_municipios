## 2026-12-18 21h27
Adicionado botão **Tela Cheia** no visualizador de Notas Técnicas e Relatórios (`templates/nts.html`, `www/js/app.js`):

- **Tela cheia nativa com fallback CSS:** botão `Tela Cheia` na barra superior do visualizador e botão `Sair da Tela Cheia` na barra interna do container (`#nts_viewer_container`), com suporte à tecla `Esc` via `fullscreenchange` e fallback em `position: fixed` caso o navegador bloqueie a API nativa.
- **Validação:** `node --check www/js/app.js` executado com sucesso.

## 2026-12-18 21h17
Suporte a **Relatórios Estratégicos (`REL*.html`)** e inclusão do **REL 01/2026** no catálogo de publicações (`handlers/conteudo.go`, `templates/nts.html`, `www/js/app.js`, `data/NTs/nts_catalogo.csv`):

- **Descoberta automática (`handlers/conteudo.go`):** `GetNTsCatalogo` ampliado para descobrir automaticamente arquivos `REL*.html` (além de `NT*.html`), atribuindo categoria padrão `"Relatórios Estratégicos"`.
- **UI (`templates/nts.html`, `www/js/app.js`):** cabeçalho, placeholder de busca e badge de contagem atualizados para contemplar Notas Técnicas e Relatórios (`Publicações`).
- **Dados (`C:\dados\aurora\NTs\`):** copiado `REL-01-2026_Investimentos_Estruturantes_Desenvolvimento_Regional_PE.html` e adicionada entrada `REL 01/2026` no `nts_catalogo.csv`.
- **Validação:** `go vet ./...` e `node --check www/js/app.js` executados com sucesso.

## 2026-12-18 11h47
Integração do handoff de regionalização do ETL (`aurora-etl`) para a aba **Gastos Estaduais** (`templates/gastos_estaduais.html`, `handlers/gastos_estaduais.go`, `README.md`, `AGENTS.md`, `.antigravity/knowledge/`):

- **Knowledge compartilhado (fonte única da verdade):** criado hardlink `.antigravity/knowledge/aurora-etl_contexto_execucao_regionalizada.md` apontando para `aurora-etl/.antigravity/knowledge/aurora-etl_contexto_execucao_regionalizada.md` e atualizado `.antigravity/knowledge/gastos_estaduais_regionalizacao.md` para referenciá-lo sem duplicação.
- **Nota Metodológica na UI (`templates/gastos_estaduais.html`):** incluídos os novos critérios **De-Para Ação/Credor** (unidades geridas pelo Hospital do Tricentenário alocadas ao município de operação real) e **Chapéu de Palha** (rateio proporcional entre os 82 municípios atendidos).
- **Backend (`handlers/gastos_estaduais.go`):** adicionado o critério `'Rateio Chapéu de Palha'` (`4094-0348`) no fallback analítico sobre `v_efisco_liquidacao`.
- **Governança (`README.md` e `AGENTS.md`):** documentada a integração com o knowledge do `aurora-etl` no `README.md` e adicionada regra no `AGENTS.md` para verificar mudanças nesse arquivo em toda conversa, avisar o usuário e atualizar a Nota Técnica na aplicação mesmo quando a demanda for em outra aba.
- **Validação:** `go vet ./...` executado com sucesso.

## 2026-12-18 11h01
Consolidação da aba **Gastos Estaduais** com o novo ETL (`etl_execucao_regionalizada.R`), MVP de **Efeito Econômico**, **Nota Metodológica** e destilação de regras/armadilhas (`handlers/gastos_estaduais.go`, `handlers/base.go`, `main.go`, `templates/gastos_estaduais.html`, `www/js/gastos_estaduais.js`, `README.md`, `AGENTS.md`, `.antigravity/knowledge/`, `.agents/skills/`):

- **Filtros & Recorte Temático:** multi-select via `bootstrap-select` (`gastos-multi-select`, sem auto-init duplicado e sem `data-container="body"`), filtro em cascata `fonte_agregada` → `fonte`, divisão das seções *Emendas Parlamentares* (universo total incl. Mod. 90) e *Fontes de Recursos* (todas as modalidades), e inclusão de `SEE`, combo `SES` e `Demais Temas` com barra empilhada e filtro rápido para *Repasses Municipalizados*.
- **Regionalização & Efeito Econômico:** municipalização via `is_regionalizado = 1` (incluindo parcelas regionalizáveis da Mod. 90: Hospitais, Mães de PE e CTM), seletor *Gasto Total | Gasto per Capita*, e novo endpoint/subseção MVP `/gastos-estaduais/efeito-economico` (*PE* vs. *Fora de PE* vs. *Não identificado* + cruzamento por `criterio_regionalizacao`).
- **Correção `v_pcp`:** `handlers/base.go` atualizado para extrair `ibge6_clean` de `cod_ibge` em `df_pcp.parquet`.
- **Documentação & Governança:** *Nota Metodológica* incorporada na UI (linguagem simples), no `README.md`, em `.antigravity/knowledge/gastos_estaduais_regionalizacao.md`, `AGENTS.md` e skills `aurora-backend-go` / `aurora-ui-padrao`.
- **Validação:** `go vet ./...` e `node --check www/js/gastos_estaduais.js` passaram sem erros.

## 2026-12-17 11h55
Documentação da regra de link simbólico (Directory Junction) da pasta `data/` (`AGENTS.md`, `.antigravity/knowledge/aurora_municipios_contexto_backend.md`, `.agents/skills/aurora-backend-go/SKILL.md`):

- Explicitado em `AGENTS.md`, na base de conhecimento de backend e na skill `aurora-backend-go` que `data/` é uma **Directory Junction** para `C:/dados/aurora/` (emulando `/app/data` no Docker), não devendo receber cópias manuais de arquivos.
- **Validação:** alteração exclusivamente documental/configuração de agente (sem mudanças em `.go` ou `.js`).

## 2026-12-17 11h22
Resiliência nos endpoints de **Programas** (`handlers/cozinhas.go`, `handlers/aguas.go`):

- **`handlers/cozinhas.go` (`GetCozinhasResumo`):** carregamento de `data/json/df_cozinhas.json` tornado não-fatal (fallback para `[]`), evitando HTTP 500 que zerava **Mães de Pernambuco**, **Chapéu de Palha**, **Transporte Escolar** e **Eficiência Energética (Ilumina PE)**.
- **`handlers/aguas.go` (`GetAguasResumo`):** carregamento de `mapa_compesa_todas_camadas.geojson`, `compesa_projetos_clean.json`, `compesa_desembolso_rel.json` e `compesa_municipios_rel.json` tornado não-fatal (fallback para FeatureCollection/`[]` vazios).
- **Validação:** revisão direta dos arquivos `.go`; execução de `go vet ./...` bloqueada pelo sandbox local do Windows (`exebox: CreateProcessSecurityEnvironment: The filename or extension is too long`), pendente validação local/Docker.

## 2026-12-17 10h26
Reativação da aba **Programas** e adequação visual/institucional (`www/js/app.js`, `templates/base.html`, `templates/landing.html`, `templates/tematicas.html`):

- **Habilitação & Navegação:** alterado `window.AURORA_ENABLE_PROGRAMAS = true` em `www/js/app.js` e removida a classe `d-none` nos 3 pontos de entrada `data-feature="programas"` (`templates/base.html` no dropdown da topbar e `templates/landing.html` nos cards de navegação e fluxos recomendados, restaurando `flex` nos cards).
- **Padronização de UI & Linguagem Institucional (`templates/tematicas.html`):**
  - Removida a badge `"Fonte: Secretarias Estaduais, STN e Governo de Pernambuco"` do cabeçalho da aba.
  - Ajustados os 13 grids de KPIs de `md:grid-cols-5` / `md:grid-cols-6` para `lg:grid-cols-4` (respeitando o limite máximo de 4 KPIs por linha).
  - Substituídos os nomes internos de datasets em badges visíveis ao usuário (`df_habitacao` → `Morar Bem PE` e `df_regularizacoes` → `PERPART / REURB`).
- **Documentação:** atualizado `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md`.
- **Validação:** revisão direta dos arquivos alterados; execução de comandos no terminal bloqueada pelo sandbox local do Windows (`exebox: CreateProcessSecurityEnvironment: The filename or extension is too long`), pendente `node --check www/js/app.js` e revisão humana.

## 2026-12-17 09h59
Criação de skills do projeto em `.agents/skills/` e atualização de `AGENTS.md`:

- **Skills criadas:**
  - `.agents/skills/aurora-ui-padrao/SKILL.md`: padrões de UI/UX (`core.css`), linguagem institucional, DataTables/CSV `pt-BR` e armadilhas de MapLibre/JS.
  - `.agents/skills/aurora-backend-go/SKILL.md`: padrões de rotas Gin, convenções JSON, env vars e armadilhas de schema DuckDB/Parquet/e-Fisco.
  - `.agents/skills/aurora-entrega-validacao/SKILL.md`: checklist de validação local no Windows (`go vet`, `node --check`), auditoria de UI e atualização documental.
- **Documentação (`AGENTS.md`):** adicionada a seção 7 listando as skills do projeto em `.agents/skills/` e referência à skill `aurora-ui-padrao`.
- **Validação:** alteração exclusivamente documental/configuração de agente (sem mudanças em `.go` ou `.js`).

## 2026-12-16 16h35 (branch `main`)
Melhorias e correções na aba **Gastos Estaduais** (`handlers/gastos_estaduais.go`, `templates/gastos_estaduais.html`, `www/js/gastos_estaduais.js`):

- **KPIs & Regionalização:** adicionados no backend (`PostGastosEstaduaisResumo`) e nos KPIs iniciais o **Valor Total Liquidado** e o indicador de **Regionalização no Painel** (`%` regionalizado diretamente aos municípios vs. `%` não regionalizável).
- **Remoção de menções a Subações:** removidas todas as referências e contagens de "subação/subações" do panorama, cards de modalidades, emendas parlamentares, fontes de recursos, série histórica, painel municipal e cabeçalhos da tabela.
- **Disclaimer de Escopo:** adicionada nota metodológica explícita no topo do painel indicando o escopo das **Modalidades 40, 41, 50, 70 (incl. 71) e 90** e dos **Grupos de Despesa 3, 4 e 5**.
- **Recorte Temático (SECULT, SETUR, SECTI e SEDUH):** criada a seção `#sec_gastos_tematico` com liquidação por modalidade nas quatro secretarias e ranking dos **Top 10 municípios** beneficiados (reativo aos filtros ativos).
- **Emendas no Mapa Municipal:** adicionados `valor_emendas` e `pct_emendas` em `PostGastosEstaduaisMapa` e `GetGastosEstaduaisMunicipio`, com destaque no tooltip do mapa, no cabeçalho municipal e nos credores beneficiados.
- **Tabela Analítica & Excel (CSV):** garantida ordenação por todas as colunas com `data-order` numérico (mês, modalidade e valor liquidado) e ajustado o exportador CSV (`exportarDetalhamentoCSVGastos`) para separadores numéricos em português (pt-BR).
- **Validação:** `go vet ./...` e `node --check www/js/gastos_estaduais.js`.

## 2026-12-16 13h45 (branch `feat/pernambuco-em-rede`)
Correções e evoluções nas abas Regiões, Mapas e UFs:

- **Aba NTs (`handlers/conteudo.go`, `main.go`, `templates/nts.html`, `www/js/app.js`):**
  - Criado carregamento dinâmico via `AURORA_DATA_DIR/NTs` (`data/NTs/`), com endpoints `/nts/catalogo`, `/nts/:arquivo` e planilha de controle `nts_catalogo.csv` + descoberta automática de novos arquivos `NT*.html`.
  - Interface redesenhada com cards no padrão da tela inicial (ícone, código, categoria, preview, palavras-chave), busca textual, filtro por categoria e alternância entre catálogo e visualizador integrado.
- **Aba Sobre (`handlers/conteudo.go`, `main.go`, `templates/sobre.html`, `www/js/app.js`):**
  - Carregamento dinâmico via `AURORA_DATA_DIR/sobre/sobre_equipe.csv` (`/sobre/equipe`), removidos Fabrício Marques, Maria Fernanda Ribeiro e Paula Guedes, e adicionada Cíntia Cunha (`cintia_cunha.jpeg`).
- **Aba Regiões (`templates/regioes.html`, `www/js/regioes.js`):**
  - Removidas as seções obsoletas `#sec_cluster0` (*Redes Urbanas & Território (REGIC)*) e `#sec_matriz_rd` (*Matriz Diagnóstica dos Municípios*) da Subaba 1 e do scrollspy (`#rd_scrollspy_nav`).
- **Aba Mapas (`templates/mapas.html`, `www/js/mapas.js`, `www/css/mapas.css`, `handlers/regioes.go`, `main.go`):**
  - **Ranking:** corrigido `renderizarRankingPanelMapas()` para usar `AuroraRedes.getMunicipioCache()`, corrigidas as propriedades de metadados (`neg`/`dec`), definida `window.focarMunicipioAbaMapas` e ampliado o suporte de ranking para **Desenvolvimento Regional (12 RDs)** e **Brasil (27 UFs)**.
  - **Redes & Fluxos OD:** corrigida a query `queryFluxos` em `handlers/base.go` (removidas referências às colunas inexistentes `f.origem_lat`/`f.origem_uf` em `regic_pe_fluxos.parquet` e adicionado `LEFT JOIN v_rede_regic_coords` para coordenadas e UFs de todas as 951 ligações); adicionadas conexões da rede (`peso_geral`) sobre a lente `Redes` com seletor de abrangência (`Internas PE`, `Estaduais`, `Nacionais`, `Apenas Polígonos`) e métricas de centralidade REGIC (`cgt`, `indice_centralidade_interm_tempo`, `indice_centralidade_interm_dist`); redesenhados os arcos em `desenharArcosFluxosNoMapa()` (cor e espessura uniformes, sem hover nas linhas, todos os pontos de origem e destino representados incluindo fora de PE, e hover nos círculos exibindo total de conexões + Top 5 origens).
  - **Nomenclatura & Linguagem Institucional:** botão `Desenvolvimento Regional` abreviado para `Des. Reg.` em `templates/mapas.html`; removidos termos técnicos internos (`padrão CONDEPE`, `CONDEPE-FIDEM`, `CONDEPE`) de indicadores/filtros em `mapas.html`, `mapas.js`, `redes.js` e `regioes.js`, e regra adicionada ao `AGENTS.md`.
  - **Regionalizações na camada Geral:** criado endpoint `/regioes/mapa-regionalizacao` (`GetRegioesMapaRegionalizacao`) e seletor `#mapas_geral_regionalizacao` permitindo colorir o mapa por RD, GERES, GRE, Consórcios, Hierarquia Urbana, Rede Imediata, Rede Regional, Região Fiscal, Macrorregião, Mesorregião, Microrregião, Bioma e Semiárido.
  - **UI & Nomenclatura:** renomeado o modo `Economia` para `Desenvolvimento Regional`, alterada a grade de modos para 2 botões por linha (`.aurora-mapas-mode-switch`) e adicionada sidebar colapsável (`toggleSidebarMapasDesktop` + botão `#mapas_btn_expand_sidebar`).
- **Aba UFs (`templates/ufs.html`, `www/js/ufs.js`):**
  - Adicionada a subaba **Comparativo** (`#subaba_ufs_comparacao`) para comparação lado a lado de até 3 UFs com cards de síntese, gráficos ECharts (Social/Educação e Fiscal) e matriz comparativa pelos 5 eixos.
- **Validação:** `go vet ./...` e `node --check` em `www/js/regioes.js`, `www/js/mapas.js` e `www/js/ufs.js`.

## 2026-12-16 13h25 (branch `feat/pernambuco-em-rede`)
Resumo das entregas e consolidação de arquitetura:

- **Integração Pernambuco em Rede (Backend):** criado `handlers/redes.go` (`InitRedesData` + 9 endpoints `/redes/*`) e adicionadas as regionalizações `rede_imediata` e `rede_regional` em `handlers/regioes.go` (totalizando 13 recortes regionais).
- **Aba Regiões (`templates/regioes.html`, `www/js/regioes.js`, `www/js/redes_subaba.js`):**
  - Unificado o *Resumo Executivo Integrado* com indicadores de acessibilidade, saúde hospitalar (CNES/SIH, ICSAP, retenção), educação básica/superior, conectividade (IBC Anatel) e aderência às divisões oficiais.
  - Adicionada a Subaba 3 (**Redes & Aderência**): Panorama das 25 Redes, Ficha da Rede (2011×2018) e Comparador de Divisões (Matriz 27×27).
  - **Enxugamento e migração:** removido o *Mapa 2: Multidimensional*, substituído o *Mapa 1* por resumo territorial/REGIC leve com atalhos diretos para a aba **Mapas**, e enxugada a *Matriz Diagnóstica dos Municípios* para focar nos indicadores-chave do resumo com ponte direta para a aba **Municípios**.
- **Aba Mapas (`templates/mapas.html`, `www/js/mapas.js`, `www/css/mapas.css`, `www/js/redes.js`):**
  - Cabeçalho compacto com 4 modos (`Geral`, `Indicadores`, `Economia`, `Redes`) e 6 lentes exclusivas em `Redes` (`Redes`, `Acesso`, `Saúde`, `Fluxos OD`, `Educação`, `Econ./Infra`), com camadas clusterizadas (Hospitais SUS, Escolas Est./Fed., Campi/Sedes IES), alcance de polos (100 km), *bypass* e mudanças 2011→2018.
  - Migrado o painel de **Ranking** de Regiões (`#mapas_ranking_panel`) e adicionado suporte a filtro por qualquer regionalização vinda de Regiões (`abrirAbaMapasComRecorte`).
- **Linguagem da interface:** removidos termos técnicos internos (`Gold`, `Parquet`) de badges, alertas e referências visíveis ao usuário (`mapas.js`, `gastos_estaduais.js`, `ficha.js`).
- **Validação:** `go vet ./...` e `node --check` aprovados nos arquivos alterados; pendente revisão humana, commit/merge e rebuild Docker.

## 2026-12-03 13h45
Resumo para nova conversa:

Os 5 componentes de card (Banner Bento, Card de Navegação, KPI Card 5 linhas, Info Card e Combo Card) foram padronizados em core.css, Regiões, UFs e Municípios, com limites de grid definidos (máx. 4 KPIs/linha; máx. 3 Info/Combo cards/linha).
A aba Programas foi desabilitada de forma reversível (AURORA_ENABLE_PROGRAMAS = false + d-none), as badges de fonte foram removidas de Regiões/UFs e a barra sticky de scrollspy foi adicionada em UFs.
Tudo foi commitado e enviado para main (c09093a); restam apenas as exceções documentadas (landing.html inline e tematicas.html se reativada) e o rebuild Docker no servidor.
