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
