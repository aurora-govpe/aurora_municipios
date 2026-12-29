# Changelog

## aurora_municipios | 2026-12-28 11:58 | branch: feat/obras-habitacao-h3 (pendente criar via git)
- **Obras & Habitação — Cenário 1 (Municípios → H3 res 8 por recorte) + Ficha Municipal + Programas:**
  - **Backend Go/DuckDB (`handlers/obras_habitacao.go`, `handlers/base.go`, `main.go`):**
    - Carregamento opcional e resiliente (`InitObrasHabitacaoData`) das novas bases aditivas: `df_mcmv_projects_pe` (view deduplicada `v_mcmv_projects_dedup` por `operation_code`), `df_mcmv_financing_summary_pe`, `df_cno_pe`, `df_cno_areas_pe` (`cno_area_m2_wins`), `df_obrasgov_pe`, `df_obrasgov_execucao_pe`, `df_obrasgov_empenhos_pe`, `df_perpart_pe`, `df_painel_obras_h3_res8_pe`, `df_habitacao` e `df_obras`.
    - Novas rotas nos 4 prefixos: `GET /obras-habitacao/{resumo,pontos,h3,h3/resumo,municipio/:ibge6}`.
    - Aplicadas regras obrigatórias: sem soma cruzada entre fontes sobrepostas, filtro `geo_source NOT IN ('centroide_municipio','sem_coord')`, remoção do empilhamento de 1.698 pontos no Recife em `obrasgov`, `cno_area_m2_wins`, ressalva de baixa completude espacial do PERPART e rótulo `R$ nominais`.
  - **Mapas → Obras & Hab. (`templates/mapas.html`, `www/js/obras_hab_mapas.js`, `www/js/mapas.js`, `templates/base.html`):**
    - Aba `#mapas_tab_habitacao` renomeada para **Obras & Hab.** mantendo compatibilidade com o modo legado (`AuroraHabitacaoH3` em fallback recolhível).
    - Em `zoom < 10`: coroplético municipal (185 polígonos já em memória) + pinos clusterizados apenas para fontes estratégicas (`MCMV`, `ObrasGov`, `PERPART`, nunca CNO bruto).
    - Em `zoom >= 10`: carga sob demanda de H3 res 8 por `bbox`, com troca real de quintis (`quintil_pe` / `quintil_rd` / `quintil_mun`) e recortes `FCU`, `Urbano/Rural` e `Descompasso RD (Q1–Q2)`.
  - **Ficha Municipal (`templates/ficha.html`, `www/js/ficha_obras_hab.js`):**
    - Adicionada seção `#sec_ficha_obras_hab` com resumo por fonte (MCMV Projetos, SEHAB, REURB/PERPART, ObrasGov Infraestrutura, CNO Popular/Mercado/Não Residencial, Contexto H3 FCU/Rural/Descompasso RD) e gráfico ECharts da série anual de financiamento MCMV/FGTS (2008–2026).
  - **Programas (`templates/tematicas.html`, `www/js/programa_obras_hab.js`):**
    - Painéis aditivos não destrutivos em **Habitação** (com filtro por modalidade MCMV) e **Obras** (ObrasGov exc. habitação + CNO não residencial), preservando os KPIs estaduais Morar Bem PE / SEHAB / CEHAB.
  - **Validação pendente no terminal local:** sandbox indisponível nesta sessão (`exebox`); executar `git checkout -b feat/obras-habitacao-h3`, `go vet ./...` e `node --check` nos 4 `.js` afetados.

## aurora_municipios | 2026-12-28 11:45 | branch: main
- **Destilação de sessão — Governança NTs, Ícones SVG e PDF de Controle (`.antigravity/knowledge/`, `HANDOFF.md`):**
  - Consolidado no conhecimento de backend o contrato fail-closed de `GET /whoami` (`X-Ruscker-User-Setor` para `PALÁCIO`, `SAESPRI` e `SEPLAG`), HTTP `403` em `/nts/*` e fallback `"icon-nav-notas-tecnicas"`.
  - Consolidado no conhecimento de UI/UX a migração de `nts_catalogo.csv` (`fa-*` → `icon-*`), a exportação A4 paisagem `window.exportarControleNTsPDF(escopo)` (`completo`, `eixos`, `temas`) e o comparativo multi-UF (máx. 10 UFs + Evolução/Ranking + PE vs. NE/BR).
  - Atualizado `HANDOFF.md` com snapshot pós-merge/deploy.

## aurora_municipios | 2026-12-28 10:47 | branch: feat/aurora-icons-logos
- **NTs — Exportação em PDF do painel de controle (`templates/nts.html`, `www/js/app.js`):**
  - Adicionados botões **`Exportar Controle (PDF)`** (cabeçalho da aba), **`PDF Eixos`** (Tabela Resumo por Eixo) e **`PDF Temas`** (Lista de Temas respeitando os filtros ativos de status e eixo).
  - Criada `window.exportarControleNTsPDF(escopo)` gerando relatório A4 paisagem pronto para impressão/PDF com cabeçalho institucional (Aurora, CONDEPE/FIDEM, SEPLAG-PE, Governo de PE), KPIs, tabelas com quebra de página limpa (`break-inside: avoid` e `thead` repetido) e sem novas dependências.

## aurora_municipios | 2026-12-24 05:38 | branch: feat/aurora-icons-logos
- **NTs — Migração dos ícones dos cards para o sprite SVG (`data/NTs/nts_catalogo.csv`, `handlers/conteudo.go`):**
  - Substituídos os 21 ícones legados `fa-*` de `nts_catalogo.csv` pelos equivalentes já existentes no sprite SVG de `templates/base.html` (`icon-*`).
  - Atualizados os fallbacks `"fa-file-lines"` em `handlers/conteudo.go` para `"icon-nav-notas-tecnicas"`.

## aurora_municipios | 2026-12-24 05:15 | branch: feat/aurora-icons-logos
- **Design System — Integração de logos, PWA e biblioteca SVG proprietária (161 ícones) sem Font Awesome:**
  - Copiados `aurora-favicon.svg`, `aurora-symbol-color.svg`, `aurora-symbol-mono-dark.svg` e `aurora-symbol-mono-light.svg` para `www/logos/`, e `aurora-icons-sprite.svg` (161 `<symbol id="icon-...">`), `apple-touch-icon.png`, `icon-192.png` e `icon-512.png` para `www/images/` a partir de `icones_logos`.
  - Criado `www/manifest.json` e adicionados favicons, `manifest.json`, `theme-color: #ff5a26`, sprite SVG inline e `logos/aurora-symbol-color.svg` na topbar em `templates/base.html`.
  - Adicionados `.aurora-icon`, `.aurora-icon-spin` (com `prefers-reduced-motion`) em `www/css/core.css`, removida a declaração não usada `.material-symbols-outlined`, e atualizado o seletor de ícone em `www/css/ufs.css`.
  - Adicionado o helper global `window.auroraIcon(id, extraClass, styleAttr)` em `www/js/core.js`.
  - Substituídas todas as ocorrências de `<i class="fas fa-...">`, `<span class="fas fa-...">`, toggles de chevron e mapas/literais JS de ícones em 10 templates HTML e 14 arquivos JS pelo padrão `<svg class="aurora-icon" aria-hidden="true"><use href="#icon-..."></use></svg>`.
  - Removido o link CDN do Font Awesome 6.4.0 de `templates/base.html` após busca global confirmar zero classes `fa-*` restantes.
  - Validado com `node --check` em todos os arquivos JS e `go vet ./...` sem erros.

## aurora_municipios | 2026-12-24 05:05 | branch: main
- **NTs — Restrição de acesso por setor (`handlers/conteudo.go`, `main.go`, `templates/base.html`, `www/js/app.js`):**
  - Seguindo o padrão de `X-Ruscker-User-Setor` do `aurora_licitacoes`, adicionados `normalizarOrgaoSetor`, `podeVerNTs` (fail-closed: apenas `PALÁCIO`, `PALÁCIO DO CAMPO DAS PRINCESAS`, `SAESPRI` e `SEPLAG`) e o endpoint `GET /api/whoami` (em todos os 4 prefixos de rota).
  - `GetNTsCatalogo` e `GetNTArquivo` agora retornam HTTP `403 Forbidden` para setores não autorizados (ou header ausente/vazio/`NÃO INFORMADO`).
  - Item **NTs** do dropdown (`#nav_item_nts`) inicia oculto (`d-none`) e só é exibido quando `/api/whoami` confirma `pode_ver_nts: true`; navegação direta via `#nts` é redirecionada para `Início` para usuários não autorizados.

## aurora_municipios | 2026-12-23 14:43 | branch: main
- **NTs — Agregação por Eixo, Lista de Temas, Responsáveis e Observações (`data/NTs/nts_catalogo.csv`, `data/NTs/nts_matriz_seminario.csv`, `handlers/conteudo.go`, `templates/nts.html`, `www/js/app.js`):**
  - `nts_matriz_seminario.csv` expandido para todos os **95 temas/pontos** da matriz com `responsavel`, `status`, `publicada_aurora` e `observacao`.
  - `nts_catalogo.csv` enriquecido com `responsavel` e `observacoes`, agora exibidos diretamente em cada card de NT.
  - KPIs corrigidos para agregar por **Eixo (14 eixos)** e **Temas respondidos (X/95)** sem inflar contagem frente às **21 publicações no Aurora**.
  - Adicionado painel recolhível com **Tabela Resumo por Eixo** e **Lista Completa de Temas** (filtros: `Todos` / `Respondidos` / `Não respondidos` e por eixo).

## aurora_municipios | 2026-12-23 14:25 | branch: main
- **NTs — Catálogo enriquecido e painel resumo (`data/NTs/nts_catalogo.csv`, `data/NTs/nts_matriz_seminario.csv`, `handlers/conteudo.go`, `templates/nts.html`, `www/js/app.js`):**
  - Enriquecido `nts_catalogo.csv` com `tipo` (`regular`, `ad_hoc`, `relatorio`), `eixo_matriz`, `nts_matriz_cods` e `status_matriz`.
  - Criado `nts_matriz_seminario.csv` com as **42 NTs únicas dos 14 eixos** da `Matriz_SeminárioPE_Encaminhamentos_Consolidada(1).csv` (**31 concluídas** — 30 no Aurora + 1 restrita, **2 em validação**, **1 em elaboração**, **7 em levantamento de dados** e **1 pendente**).
  - `GET /api/nts/catalogo` agora retorna o objeto dinâmico `resumo`, exibido em 4 KPIs no topo da aba **NTs** (mais badge do eixo em cada card).

## aurora_municipios | 2026-12-23 09:03 | branch: main
- **Gastos Estaduais — KPIs expansíveis e quebra DEA (`handlers/gastos_estaduais.go`, `templates/gastos_estaduais.html`, `www/js/gastos_estaduais.js`):** substituído o flip pela extensão sincronizada dos 4 cards no padrão de Regiões (**`Aprofundar análise`** em laranja + `fa-chevron-down` rotacionável; clicar em qualquer card expande/recolhe os 4 juntos). KPI 1 agora exibe a abertura **Despesa Regular vs. DEA** (`fichafinan_in_dea` via `v_efisco_liquidacao`).

## aurora_municipios | 2026-12-23 08:23 | branch: main
- **Gastos Estaduais — Flip nos 4 KPIs (`handlers/gastos_estaduais.go`, `templates/gastos_estaduais.html`, `www/js/gastos_estaduais.js`):** clicar no ícone superior direito de cada card alterna para visão detalhada: KPI 2 (`% regionalizado por modalidade`), KPI 3 (`% credores em PE, fora de PE e não ident./CPF`) e KPI 4 (`% municípios atendidos por modalidade / 185`). KPI 1 exibe aviso claro de dependência de coluna de competência/não liquidado no ETL (`etl_execucao_regionalizada.R` extrai apenas `valor_liquido_le_2`).

## aurora_municipios | 2026-12-23 08:13 | branch: main
- **Gastos Estaduais — DER-PE por km/município (`handlers/gastos_estaduais.go`, `templates/gastos_estaduais.html`, `README.md`, `.antigravity/knowledge/aurora-etl_contexto_execucao_regionalizada.md`):**
  - Atualizada a Nota Metodológica e o subtítulo do mapa para documentar os 4 novos critérios do DER-PE (`Rateio DER (PE na Estrada km)`, `Rateio DER (PE na Estrada igual)`, `Rateio DER (Rodovia km)` e `Rateio DER (DRO km)`, `2020–2026`, `+6.801` linhas na bridge, `30,2%` regionalizado em 2026).
  - Atualizado o fallback `useLiq` em `PostGastosEstaduaisEfeitoEconomico` com a CTE `bridge_crit` (`LEFT JOIN` 1:1 em `chave_convenio, ano_clean, mod_clean`), preservando dinamicamente todos os critérios regionalizados (inclusive `De-Para Ação/Credor` e `Rateio DER (...)`) mesmo com filtros de UG/Fonte ativos.
- **Operação pendente:** reiniciar o backend/container para recarregar `v_efisco_bridge` em RAM e limpar o cache.

## aurora_municipios | 2026-12-22 21:03 | branch: main
- **UFs — Variação PE vs. Nordeste e Brasil (`templates/ufs.html`, `www/js/ufs.js`):** bloco 3 exibe **barras horizontais agrupadas** comparando diretamente a variação percentual real (`%`) de **Pernambuco**, **Nordeste** e **Brasil** lado a lado a partir de `0%`. Removido o switch *Alinhar polaridade* (mantendo a polaridade correta nos pills `PE melhor que NE` e `PE melhor que BR`), com rótulos de valor nas pontas das barras e diferença em `p.p.` no tooltip. Zero alterações de backend ou ETL.

## aurora_municipios | 2026-12-22 20:52 | branch: main
- **UFs — Comparativo multi-estado (`templates/ufs.html`, `www/css/ufs.css`, `www/js/ufs.js`):** substituídos os 3 selects por grade de chips agrupada por Grande Região (`PE ★` fixo em laranja Aurora + até 9 UFs, **máx. 10 UFs simultâneas**), com presets rápidos (**Nordeste**, **Vizinhos**, **Top 5 BR**, **Sudeste**, **Limpar**), cores sincronizadas entre chip/gráfico/card e legenda rolável.
- **UFs — Evolução Histórica e Ranking Nacional (27 UFs):** adicionado bloco lado a lado com seletor de indicador (5 eixos socioambientais e fiscais), gráfico de linhas suaves comparando PE, UFs selecionadas e médias **Brasil** (tracejado) / **Nordeste** (pontilhado), e gráfico de barras horizontais com as 27 UFs ranqueadas + linhas de referência BR/NE e destaque de cor (PE, selecionadas, demais NE e demais UFs). Clicar em um período na evolução atualiza o ranking nacional.

## aurora_municipios | 2026-12-22 20:33 | branch: main
- **Destilação de sessão — Reestruturação Setorial & Dados de Produção (`handlers/base.go`, `templates/ficha.html`, `www/js/ficha.js`):** consolidado o registro das alterações já integradas na `main` (`993cec6..4670e90`, merge de `feature/reestruturacao-setorial-servicos-industria-agro`):
  - **Backend (`handlers/base.go`):** carga em RAM no DuckDB de 7 novas bases Parquet (`v_agricultura_pam`, `v_agricultura_lspa`, `v_pam_agricultura`, `v_ppm_pecuaria`, `v_ppm_aquicultura`, `v_credito_rural`, `v_pim_industrial`).
  - **Fichas Municipais (`templates/ficha.html`, `www/js/ficha.js`):** criada `#sec_servicos` (vocações, 5 KPIs de trabalho e InfoCom); `#sec_indicadores_economicos` enxugada para macro trabalho geral, conectividade e comércio exterior; `#sec_agricultura_estiagem` atualizada com vocações `cnae_agro`, 5 KPIs, PAM/PPM/Aquicultura/SICOR e referência estadual de estiagem/quebra de safra (LSPA); `#sec_industria` com vocações, 5 KPIs e card único estadual de referência PIM-PF (`#ficha_kpi_pim_indice_pe`), removendo séries PE vs. BR redundantes.
- **Operação / Deploy de dados:** listados os 7 novos `.parquet` ignorados pelo Git para envio ao volume `data/parquet/` do servidor + recomendação de atualizar `data/json/metadados_indicadores_mun.json` e reiniciar/recompilar o container.
- **Governança (`AGENTS.md`):** registrada a preferência permanente de sempre criar branch de feature e aguardar validação antes de merge/push para `main`.

## aurora_municipios | 2026-12-22 20:22 | branch: main
- **Municípios (`www/css/ficha.css`):** trocados os ícones `+` / `−` de `.ficha-abrir-painel` e `.ficha-map-toggle` pelo mesmo ícone chevron rotacionável usado em Regiões (`.rd-toggle::after`).
- **Navbar global (`www/css/core.css`, `www/css/ufs.css`, `www/css/mapas.css`):** padronizado o posicionamento de `#btn-back-to-top` e `#aurora-chat-toggle-btn` na barra superior em todas as abas (desktop `>= 992px`) e no canto inferior direito no mobile (`< 992px`), removendo exceções locais de UFs e Mapas.
- **Gastos Estaduais — Mapa (`www/js/gastos_estaduais.js`):** padronizados os rótulos das modalidades no painel lateral e no popup do mapa para `"Mod. [cod] - [nome resumo]"` (`Mod. 40 - Transf. a Municípios`, `Mod. 41 - Fundo a Fundo`, `Mod. 50 - Inst. Privadas s/ Fins Lucr.`, `Mod. 70 - Consórcios Públicos`, `Mod. 90 - Aplicações Diretas`).

## aurora_municipios | 2026-12-22 16:12 | branch: main
- **Gastos Estaduais — Efeito Econômico (`handlers/gastos_estaduais.go`, `www/js/gastos_estaduais.js`):** endurecidas as queries `top_ufs_fora` e `top_municipios_pe` em `PostGastosEstaduaisEfeitoEconomico` (removido `NULLIF` aninhado, `ORDER BY 3 DESC`, `sql.NullString`, fechamento imediato de `rows` e log explícito de erros SQL/scan antes silenciados). Ajustado `grid.containLabel: true` nos gráficos `gastos_chart_econ_mod` e `gastos_chart_econ_uf` para evitar corte de `"R$"` no eixo Y.
- **Validação:** `go vet ./...` e `node --check www/js/gastos_estaduais.js` pendentes no Windows (erro do sandbox `CreateProcessSecurityEnvironment: The filename or extension is too long`).

## aurora_municipios | 2026-12-22 16:05 | branch: main
- **Nota Metodológica de Gastos Estaduais (`templates/gastos_estaduais.html`, `README.md`, `.antigravity/knowledge/aurora-etl_contexto_execucao_regionalizada.md`):** atualizada a documentação para refletir a qualificação de credores genéricos (`^PF`) via Ordens Bancárias (`ordembancaria_com_dh_2023..2026.csv`, 2023–2026) no ETL `etl_execucao_regionalizada.R`, incluindo novos volumes dos Parquets (2.178.786 / 99.924 / 379.421 linhas), substituição de `PF88888280` na SEE mod. 40 (`4529-*`) e manutenção de `CPF_11` sem UF/município.
- **Operação pendente:** reiniciar o backend/container para recarregar `v_efisco_bridge` e `v_efisco_dim_credor` em RAM e limpar caches de Gastos Estaduais.

## aurora_municipios | 2026-12-22 15:07 | branch: main
- **Aba Mapas (`templates/mapas.html`, `www/css/mapas.css`, `www/js/mapas.js`, `templates/base.html`, `templates/landing.html`, `www/js/app.js`):** consolidado o registro da criação do estúdio cartográfico *split-screen* em tela cheia com **Mapa Geral** (6 camadas territoriais + malhas municipais/RDs + rotas curvas REGIC via `fluxos_pe` em `POST /api/regioes/data`) e **Indicadores** municipais.
- **Recorte `Brasil (UFs)` em Mapas:** adicionado seletor de recorte `Pernambuco` ↔ `Brasil (UFs)` consumindo `ufs_brasil.geojson` via `/api/data/geojson/ufs_brasil.geojson` e `/api/ufs/{filtros,metadados,ranking}`, com filtro por Grande Região, destaque permanente de PE, legenda coroplética resiliente à ausência da malha e drawer lateral com bandeira e benchmarks `NE`/`BR`.

## aurora_municipios | 2026-12-22 15:02 | branch: main
- **Economia Regional por RD (`handlers/economia_regional.go`, `handlers/economia_regional_diagnostico.go`, `www/js/economia_regional.js`):** integrados os 4 Parquets pré-computados (`df_base_rd_setor`, `df_ql_rd`, `df_hhi_rd`, `df_shift_share_rd`, 2015–2025, 12 RDs, CNAE 2.0) e `df_indicadores_complementares_rd.parquet` (`v_eco_complementares_rd`) + JSONs (`perfis_estruturais_12_rds.json`, `templates_diagnostico_dinamico.json`) para gerar o Diagnóstico Dinâmico (Blocos A e B) em `#eco_bloco_orientacoes` com formatação pt-BR e fallback `"n.d."`.
- **Regiões, Metadados, Municípios e Mapas:** adicionada subseção **Desenvolvimento Regional** (com notas explicativas em linguagem simples e exemplos reais 2025), subaba **Comparativo Regional** (até 3 RDs via `GET /economia-regional/comparar`), carga programática sob demanda em Regiões (`POST /regioes/resumo`, `/regioes/regic-base`, `/regioes/regic-fluxos`, `/regioes/mapa-indicador`, `/regioes/matriz`), povoamento de 11 indicadores em `GetFichaMetadados`, card contextual da RD em **Municípios** e modo **Economia RD** em **Mapas**.
- **Validação:** criados testes em `handlers/economia_regional_diagnostico_test.go` (`TestEconomiaRegionalOrientacoesTodasRDs`); `go vet ./...` e `node --check` aprovados sem erros (execução de `go test` pendente em Docker Linux devido ao link CGO MinGW de `libduckdb.a` no Windows).

## aurora_municipios | 2026-12-22 14:35 | branch: main
- Revisão de destilação dos artefatos: incorporados em `.antigravity/knowledge/` os registros de NTs/Relatórios (`REL*.html` em `GetNTsCatalogo` e leitor em tela cheia `#btn_tela_cheia_nt` / `alternarTelaCheiaNT` com fallback CSS).
- `HANDOFF.md` atualizado mantendo os próximos passos de Fichas Municipais (regra temporal de Convênios/Iniciativas) e validações em Docker.

## aurora_municipios | 2026-12-22 14:30 | branch: main
- Destilação de encerramento da sessão (repositório limpo no `main` e sincronizado com `origin/main`).
- Consolidados os aprendizados de Habitação H3 (pontos coloridos por quintil + hexágonos sob demanda em `zoom >= 10`) e Fichas Municipais (`#ficha_kpi_*` visível em `kpi_estetica_modal.js`, proteção contra respostas atrasadas em `ficha.js`, filtro `MAX(ano)` em `PostFichaData` e remoção dos gráficos de Iniciativas/Emendas).

## 2026-12-22 | Fichas Municipais — Emendas Parlamentares (ano atual e isolamento por município)
- Corrigida a causa raiz do congelamento de valores antigos (ex.: Recife) nos cards de **Iniciativas**, **Convênios** e **Emendas Parlamentares** ao trocar de município: em `www/js/kpi_estetica_modal.js`, `aplicarEsteticaUFsNoCardStatico` movia `#ficha_kpi_*` para um `<div>` oculto (`display: none`), impedindo que atualizações subsequentes chegassem ao número visível; o ID agora permanece diretamente no `<span class="aurora-kpi-number">` visível e `.aurora-kpi-card` foi incluído no `closest(...)`.
- Corrigido também o tratamento de concorrência em `www/js/ficha.js` (`window._fichaReqSeq`) e sincronização com `json.municipio`, além do filtro explícito por `MAX(ano)` em `handlers/ficha.go` (`PostFichaData`) e `renderizarEmendasFicha`.
- Removidos os gráficos das seções **Iniciativas de Desenvolvimento Regional** e **Emendas Parlamentares** em `templates/ficha.html`, mantendo apenas os cards de KPIs.
- Validação executada: `go vet ./...`, `node --check www/js/kpi_estetica_modal.js`, `node --check www/js/ficha.js` e sondagem direta em `/api/ficha/data` (Pesqueira `261090`: 30 iniciativas/convênios e 6 emendas, R$ 2,03 Mi, R$ 0 pago).

## 2026-12-22 | Paleta dos botões do Aurora
- Restabelecidos o laranja #FF5A26 e o branco nos textos e ícones de botões primários e seleções ativas. Removidas exceções de cores em `www/css/` (core, mapas, metadados, nts e ufs) e `templates/gastos_estaduais.html`.
- Conferência de cores computadas via Playwright em 1280 × 800 e 390 × 844 e `git diff --check`. A combinação institucional tem contraste de 3,11∶1 para texto branco.

## 2026-12-22 | Filtros e modais
- Em `www/css/core.css` e `www/js/` (app, ficha, kpi_estetica_modal, programa, gastos_estaduais e mapas), corrigidos alternância de diálogos, foco, contraste, toque, sugestões e controles de Obras. O mapa de Obras usa glifos Noto Sans Regular do MapLibre.
- Validação com `node --check`, `git diff --check`, sloplint e Playwright nas dez abas com APIs reais. Resultados em `docs/audit/hallmark_ui_filtros_modais_20261222.md`.

## 2026-12-22 | Validação integrada do Aurora
- Em `www/js/app.js`, preservados os links diretos, ajustado o banner móvel de Programas e registrado o símbolo da Aurora como ícone. Corrigidos contraste e áreas de toque nos dados carregados em `www/js/ufs.js`, `www/js/gastos_estaduais.js` e `www/css/{core,regioes,mapas}.css`.
- Validados os três scripts com `node --check`, além de `git diff --check`, sloplint estático e Playwright contra APIs reais em 1280 × 800 e 390 × 844. Resultados em `docs/audit/hallmark_ui_integrada_20261221.md`.

## 2026-12-21 | Consistência visual entre abas
- Em `www/css/` (core, mapas, regioes, nts e metadados) e `templates/` (landing, ficha, mapas, tematicas, nts, metadados e sobre), ampliados alvos móveis, ajustado o contraste e uniformizados títulos e recuos. Em Mapas, a assistente tem espaço reservado com as camadas abertas.
- Validação com `git diff --check`, sloplint estático e Hallmark Lite via Playwright nas dez abas em 1280 × 800 e 390 × 844. Métricas dos templates iniciais e limites em `docs/audit/hallmark_ui_consistencia_20261221.md`.

## 2026-12-21 | Cabeçalho e menu | Navegação acessível
- Centralizados contraste e alvos móveis em `www/css/core.css`, removendo duplicações em `nts.css`, `metadados.css` e `sobre.css`. Em `templates/base.html` e `www/js/app.js`, o menu indica a página atual e devolve o foco ao seletor após a escolha.
- Validação com `node --check www/js/app.js`, `git diff --check`, sloplint estático e Hallmark Lite em 1280 × 800 e 390 × 844. Resultados em `docs/audit/hallmark_ui_cabecalho_menu_20261221.md`.

## 2026-12-21 | Assistente Aurora | Navegação e leitura da conversa
- Ajustados foco, menu móvel, áreas de toque, contraste, anúncios de respostas, rolagem de tabelas e código e preferência por movimento reduzido em `templates/base.html`, `www/js/app.js` e `www/css/core.css`.
- Validação com `node --check www/js/app.js`, `git diff --check`, sloplint e Hallmark Lite via Playwright com respostas simuladas em 1280 × 800 e 390 × 844. Resultados em `docs/audit/hallmark_ui_assistente_20261221.md`.

## 2026-12-21 | Sobre | Acessibilidade da equipe e do cabeçalho
- Em `www/css/sobre.css`, ampliados os alvos de toque no celular, ajustado o contraste do seletor e removido o deslocamento dos cartões quando há preferência por movimento reduzido.
- Validação com `git diff --check`, sloplint estático e Hallmark Lite via Playwright em 1280 × 800 e 390 × 844 com a resposta da equipe simulada. Métricas em `docs/audit/hallmark_ui_sobre_20261221.md`.

## 2026-12-21 | Metadados | Consulta móvel e navegação por teclado
- Em `templates/metadados.html`, `www/js/app.js`, `www/css/metadados.css` e `www/style.css`, a busca e a paginação ficam fora da rolagem horizontal. O indicador é a primeira coluna fixa e abre o modal por teclado com retorno do foco. Ajustados contraste, cabeçalho, espaçamento e áreas de toque.
- Validados `node --check www/js/app.js`, `git diff --check` e Hallmark Lite com análise estática e Playwright em 1280 × 800 e 390 × 844, com API simulada. Resultados e ressalvas em `docs/audit/hallmark_ui_metadados_20261221.md`.

## 2026-12-21 | NTs | Catálogo e leitura em telas estreitas
- Ajustados cabeçalho, foco, contraste, categorias e títulos em `templates/nts.html`, `www/js/app.js`, `www/css/nts.css` e `www/style.css`. Em `handlers/conteudo.go`, a resposta das notas antigas corrige quebras literais em strings de compartilhamento sem alterar a fonte em disco. Corrigidos também os escapes no compilador do projeto vizinho `aurora_apresentacoes_nts`.
- Passaram `node --check www/js/app.js` e `go vet ./...`. Hallmark Lite com análise estática sem renderização e Playwright no Edge com API simulada em 1280 × 800 e 390 × 844. Resultados e limites em `docs/audit/hallmark_ui_nts_20261221.md`.

## 2026-12-21 | Gastos Estaduais | Filtros, indicadores e navegação móvel
- Ajustados o empilhamento dos seletores, o agrupamento dos filtros, o contraste, a navegação pelas oito seções e as colunas fixas em `templates/gastos_estaduais.html` e `www/js/gastos_estaduais.js`. Mantidas as regras de regionalização.
- Passaram `node --check www/js/gastos_estaduais.js` e `git diff --check`. Hallmark em escopo de aplicativo com `--render` registrou zero falhas e dois avisos estáticos. Sem Puppeteer, a checagem intermediária usou Playwright no Edge com API simulada. A repetição final e os novos JPEGs ficaram pendentes por limite da revisão automática. Ver `docs/audit/hallmark_ui_20261221.md`.

## 2026-12-21 | UFs | Painel e comparativo em desktop e celular
- Reorganizados os destaques, a síntese, os controles e a navegação por teclado. A tabela mantém os indicadores visíveis durante a rolagem horizontal e a assistente tem espaço reservado.
- O comparativo usa o IDEB da rede total, separa as escalas de educação e desocupação e informa os períodos. Valores ausentes ficam distintos de zero. Removidas as notas presumidas de CAPAG e a substituição de investimentos liquidados por despesas de capital empenhadas.
- Arquivos envolvidos incluem `templates/ufs.html`, `www/js/ufs.js`, `www/css/ufs.css`, `www/style.css` e a memória de UI/UX.
- Validação com `node --check www/js/ufs.js` e `sloplint.mjs --genre modern-minimal --scope app --render` com HTML e CSS agrupados. Sem Puppeteer no Hallmark, a renderização foi feita via Playwright no Edge, com respostas simuladas a partir dos dados locais. A API em execução e a paginação final do PDF permanecem fora dessa verificação.

## 2026-12-21 14:10 | Encerramento da sessão | Auditoria visual — $hallmark
- Início, Fichas Municipais e Regiões passaram por auditoria em desktop e mobile. Programas e Mapas tiveram revisão separada apenas de Habitação.
- A sessão incluiu correções de código e interface de P0 a P3. O encerramento alterou somente a documentação.
- Atualizados `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md` e `CHANGELOG.md` com a cobertura, as decisões e as validações pendentes.

## aurora_municipios | 2026-12-21 14:03 | branch: codex/aurora-inicio-p0
- P2 e P3 de Habitação em `handlers/habitacao_h3.go`, `www/js/habitacao_h3.js`, `www/js/programa.js`, `www/js/mapas.js` e `www/css/habitacao_h3.css`. Resumo e atributos dos hexágonos sob demanda, cache por versão dos arquivos, índice espacial em memória e reaproveitamento de área. Detalhes por clique ou toque, indicadores de Q1, barras de participação e ranking com filtro próprio e foco no mapa. Atualizados `README.md` e os contextos de backend e UI em `.antigravity/knowledge/`.
- Validação com `go vet ./...`, `node --check` nos três scripts, `git diff --check` e Chrome via Playwright em 1366 e 390 px. Conferidas as células por comparação com varredura integral, troca de cenário, recorte, ranking e toque nas duas abas. O servidor ativo usa a resposta completa. A separação foi simulada no navegador com os dados locais. Cache e invalidação aguardam validação em execução com o novo binário.

## aurora_municipios | 2026-12-21 13:49 | branch: codex/aurora-inicio-p0
- P0 e P1 da Habitação em `www/js/mapas.js`, `www/js/programa.js`, `www/js/habitacao_h3.js` e `www/css/habitacao_h3.css`. Corrigidos escopo da legenda, ordem das camadas, contagem dos agrupamentos sem fonte de glifos, troca de recorte e retorno de consultas atrasadas. Limite de Q1 e cobertura por fonte vêm da API. Células sem população e renda indisponível têm identificações distintas. Adicionados avisos e nova tentativa para os dados e a malha.
- Atualizada a memória de UI em `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md`. Validação com `node --check` nos três scripts e `git diff --check`. Chrome via Playwright em desktop e emulação móvel, com APIs locais, falhas 503 simuladas e troca de visão durante a consulta. Conferidos 119 e 166 locais, 114.211 células e transição PE/UFs.

## aurora_municipios | 2026-12-21 08:45 | branch: codex/aurora-inicio-p0
- Corrigidos os erros de compilação em `handlers/habitacao_h3.go` (`errors.New` e `fmt.Errorf` na função `indisponivel`) para o endpoint `GET /habitacao/h3` registrado em `main.go`.
- Concluída a integração da camada territorial de Habitação (malha H3 de renda do entorno e locais georreferenciados) em `www/js/habitacao_h3.js`, na aba **Programas** (`templates/tematicas.html`, `www/js/programa.js` — visão **Renda e proximidade**) e na aba **Mapas** (`templates/mapas.html`, `www/js/mapas.js` — modo **Habitação**), com alternância entre `Concluídas ou em execução` e `Carteira completa`, recorte de quintis (`PE` vs. `Municípios com local`), destaque de lacunas em Q1, ranking municipal clicável e nota metodológica explícita.
- Otimizada a renderização em `www/js/habitacao_h3.js`, `www/js/programa.js` e `www/js/mapas.js`: os pontos de projetos recebem diretamente a cor do quintil (`Q1`–`Q5`) via `hexagonos[id_hex]`, e a malha GeoJSON de 114.211 hexágonos só é carregada e filtrada para a viewport quando `zoom >= 10` (ou ao clicar em um município para aproximar).
- Validação executada: `go vet ./...` e `node --check` em `www/js/habitacao_h3.js`, `www/js/programa.js` e `www/js/mapas.js` (todos aprovados sem erros).

## aurora_municipios | 2026-12-21 08:00 | branch: codex/aurora-inicio-p0
- P3 de Regiões em `www/js/regioes.js`, `www/js/redes_subaba.js`, `www/js/economia_regional.js`, `www/css/regioes.css` e `templates/regioes.html`. Unificada a referência estadual por ano, ampliados controles, revisados foco, movimento reduzido, ordenação e leitura de Redes no celular. Adaptados gráficos, legendas, estados sem dados e espaçamentos. Documentação em `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md`.
- Validação com `node --check` nos três scripts e `git diff --check`. Chrome via Playwright com o template atualizado em memória, APIs locais e nove larguras entre 320 e 1920 px. Verificados teclado, troca de referência, ordenação, redimensionamento e cenários simulados de ausência de dados ou falha.

## aurora_municipios | 2026-12-21 07:52 | branch: codex/aurora-inicio-p0
- P2 de Regiões em `templates/regioes.html`, `www/css/regioes.css` e `www/js/regioes.js`. Compactados os quatro indicadores, revisados os títulos e simplificado o resumo executivo com destaques complementares. Padronizada a exibição numérica em pt-BR e eliminada a repetição de fibra óptica quando faltam dados de Redes.
- Documentação em `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md`. Validação com `node --check`, `git diff --check` e Chrome via Playwright em 11 larguras de 320 a 1366 px, com o template atualizado em memória, APIs locais e simulação de resposta vazia de Redes.

## aurora_municipios | 2026-12-21 07:44 | branch: codex/aurora-inicio-p0
- P1 de Regiões em `templates/regioes.html`, `www/css/regioes.css` e `www/js/regioes.js`. Cabeçalho territorial, filtros rotulados, busca na barra fixa, navegação por seções, seis painéis recolhíveis e relatórios por contexto. Preservados os gradientes e a ordem das marcas.
- Corrigida a leitura dos dados atuais nas tabelas de especialização e competitividade em `www/js/economia_regional.js`. Documentado o comportamento em `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md`.
- Validação com `node --check` nos dois scripts, `git diff --check` e Chrome via Playwright entre 320 e 1366 px. Usados o template atualizado em memória e as APIs reais do servidor local. Conferidos troca de território, painéis, gráficos e conteúdo dos PDFs do diagnóstico, comparativo e redes.

## aurora_municipios | 2026-12-21 07:26 | branch: codex/aurora-inicio-p0
- P0 de Regiões em `templates/regioes.html`, `www/css/core.css` e `www/css/regioes.css`. Ajustados abas, filtros e selos para telas estreitas. Assistente e retorno ao topo ocupam áreas reservadas, sem alterar os gradientes.
- Em `www/js/regioes.js`, `www/js/economia_regional.js`, `www/js/redes.js` e `www/js/redes_subaba.js`, consultas por painel com estados de carregamento, ausência e erro, nova tentativa, proteção contra respostas atrasadas e bloqueio do PDF sem dados essenciais. Atualizada a memória de UI.
- Chrome em oito larguras de 320 a 1920 px. As rotas locais de resumo, economia e redes retornaram 404. Para testar a apresentação, usamos a resposta local de `/api/regioes/data` no diagnóstico somente em memória e simulamos a recuperação das demais subabas. Verificados nomes longos, zero e ausência, troca rápida de seleção e acionamento da impressão. Validação com `node --check` nos quatro scripts e `git diff --check`. Pendente a conferência dos dados com o backend atualizado.

## aurora_municipios | 2026-12-20 18:03 | branch: codex/aurora-inicio-p0
- P3 das Fichas Municipais em `templates/ficha.html`, `www/css/ficha.css`, `www/js/ficha.js` e `www/js/kpi_estetica_modal.js`. Unidades de saúde e segurança conforme metadados, cobertura pré-natal em percentual, variação zero neutra, ações identificadas por indicador e filtros associados aos rótulos.
- Tabela comparativa com municípios identificados por valor em telas pequenas, tratamento de empates e distinção entre ausência e zero na cobertura de fibra. Gradiente e ordem institucional preservados. Atualizados `HANDOFF.md` e a memória de UI.
- Chrome com API local, templates da branch em memória e larguras de 320, 390, 1366 e 1440 px. Comparação com dois e três municípios, PDF da vista atual e eventos de impressão com DataTable temporária de 25 linhas. Executados `node --check` nos dois scripts e `git diff --check`. O executável local sinalizou erro de pré-cálculo do REGIC, fora dos fluxos testados.

## aurora_municipios | 2026-12-20 17:52 | branch: codex/aurora-inicio-p0
- Consolidadas as decisões do Início (P0–P3) e das Fichas Municipais (P0–P2) em `AGENTS.md` e `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md`, com o gradiente original e a ordem das marcas.
- Registrado o fluxo de revisão visual em `.agents/skills/aurora-entrega-validacao/SKILL.md` e criado `HANDOFF.md` com a cobertura dos testes e as validações pendentes.
- Conferidos a branch, os registros anteriores e a estrutura da documentação. Nenhum código da aplicação alterado nesta destilação.

## 2026-12-20
P2 das Fichas Municipais (`templates/ficha.html`, `www/css/ficha.css`, `www/js/ficha.js` e `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md`).

- Cards de cinco linhas com menos espaçamento, ações maiores e títulos sem caixa alta forçada. Formatação pt-BR no resumo, mapa, indicadores e comparativo.
- Comparação com títulos mais curtos, quatro destaques que mostram empates e radar adaptado à largura disponível. Gradiente original preservado.
- Validação com `node --check www/js/ficha.js`, `git diff --check` e Chrome com API local e templates da branch em memória. Grade verificada em sete larguras de 320 a 1440 px, radar em 320, 390 e 1440 px, comparação com dois e três municípios e simulação de dados insuficientes.

## 2026-12-20
P1 das Fichas Municipais e marcas institucionais (`templates/base.html`, `templates/ficha.html`, `www/css/core.css`, `www/css/ficha.css`, `www/js/ficha.js` e memória de UI).

- Cabeçalho com a marca da CONDEPE à esquerda da SEPLAG, seguida do Governo de Pernambuco. Preservado o gradiente do comparativo.
- Identificação e resumo antes dos mapas, perfil inicialmente aberto, 13 painéis com controles individuais e coletivos, navegação agrupada com abertura automática e seletor de município na barra fixa.
- Menu Relatórios e PDF reúne resumo, relatório completo e visualização atual. Removidos eventos obsoletos do botão de topo e um redimensionamento duplicado da aba Programas.
- Validação no Chrome com templates da branch em memória e API local, 15 larguras de 320 a 1920 px, 18 atalhos internos, troca de município, mapas e três PDFs em memória. A ficha consultada não apresentou tabelas paginadas para verificar a restauração da página. Executados `node --check www/js/ficha.js` e `git diff --check`.

## 2026-12-20
Correções P0 em Fichas Municipais e Comparativo Municipal (`templates/ficha.html`, `www/css/ficha.css`, `www/css/core.css`, `www/js/ficha.js` e memória de UI).

- Ajustados cabeçalhos, selos, nomes longos e seletores. Assistente e retorno ao topo compartilham o posicionamento do Início. Gradiente do comparativo preservado.
- Mapa Geral e Mapa Multidimensional com tela cheia, legendas recolhíveis e controles maiores em telas pequenas. Painel de camadas recolhível no Mapa Geral. No mapa multidimensional, o toque permite consultar antes de abrir outra ficha.
- Chrome com template da branch em memória e dados do servidor local. Conferidas larguras de 320 a 1920 px, seleção de Santa Cruz do Capibaribe, comparativo, legendas, painel de camadas, entrada e saída da tela cheia e consulta por toque de Caruaru para Betânia. Executados `node --check www/js/ficha.js` e `git diff --check`.

## 2026-12-19
P3 no Início (`templates/landing.html`, `www/css/core.css`, `www/js/landing.js`, `www/js/ficha.js` e memória de UI).

- Cada indicador apresenta o próprio ano de referência. Removidos a data estimada e os valores estáticos de reserva. Estados de carregamento, falha e disponibilidade parcial com nova tentativa.
- Busca com seleção por teclado e indicação de foco, botões de módulos padronizados, guia expansível e controles no cabeçalho do desktop. Gradiente original preservado.
- Chrome com template da branch em memória e API local, 13 larguras de 320 a 1920 px. Testados busca, guia, assistente, respostas simuladas de erro, ausência e disponibilidade parcial e recuperação com a API real. Validação de sintaxe com `node --check` nos dois scripts.

## 2026-12-19
Acabamento P2 no Início (`templates/landing.html`, `www/css/core.css` e memória de UI).

- Restaurado o gradiente original do Aurora a 135°. Texto de apoio maior, atalhos com fundo próprio e largura máxima de 1440 px no Início.
- Indicadores alinhados, cards de navegação compactos, descrições curtas e remoção de selos redundantes, setas e transições genéricas.
- Chrome com template da branch em memória e dados do servidor local. Verificadas 11 larguras de 320 a 1920 px sem excesso horizontal, oito módulos, sugestão de Caruaru, foco em Ver módulos e abertura do assistente.

## 2026-12-19
Melhorias P1 no Início (`templates/landing.html`, `www/css/core.css` e memória de UI).

- Banner mais curto e com maior contraste. Acesso institucional pelo cabeçalho ou menu e atalho “Ver módulos” com transferência de foco.
- Cabeçalho dos indicadores adaptado ao celular e grade compacta com duas colunas a partir de 375 px e quatro a partir de 1024 px.
- Chrome com templates e estilos locais em memória, sem servidor ou dados ao vivo. Conferidas 11 larguras de 320 a 1920 px, sem excesso horizontal em `main`, e navegação do atalho em 390 e 1280 px.

## 2026-12-19
Correções P0 na página inicial (`templates/landing.html`, `www/css/core.css` e memória de UI).

- Selos e informações de atualização passam a quebrar linha. A busca usa “Município ou região” e separa campo, sugestões e botão abaixo de 375 px.
- Assistente e retorno ao topo ficam fora do conteúdo rolável do Início.
- Validação no Chrome com o template da branch aplicado em memória sobre localhost e CSS servido localmente. Conferidas larguras de 320, 375, 390, 768, 1024, 1280 e 1920 px, sugestões municipais e regionais, retorno ao topo e abertura do assistente.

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
