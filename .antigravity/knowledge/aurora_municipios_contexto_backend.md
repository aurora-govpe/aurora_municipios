# Aurora Municípios — Contexto Técnico do Backend Go

## 1. Arquitetura e Endpoints
- **Stack**: Go + Gin (`gzip` nativo), templates HTML em `templates/*` (`base.html` como shell SPA) e estáticos em `www/`.
- **Bancos de Dados**:
  - **DuckDB em RAM (`sql.Open("duckdb", "")`)**: carrega views/tabelas a partir dos Parquets em `data/parquet/` via `handlers.InitData()` (`v_indicadores`, `v_metadados_mun`, `v_demografia`, `v_fiscais`, `v_regic`, `v_fluxos`, etc.) e `handlers.InitRedesData()` (`handlers/redes.go` — tabelas do estudo *Pernambuco em Rede*: municípios, fluxos OD, aderência 27×27, educação superior por área e resumo estadual).
  - **SQLite (`data/aurora_system.sqlite`)**: WAL + `busy_timeout=5000` para cache de IA e metadados do sistema.
  - **GeoJSON em memória (`handlers/base.go`)**: `GeoJSONFeaturesByIBGE6` indexa as 185 feições de `data/geojson/empresas_municipios_pe.geojson` por `ibge6` para lookup $O(1)$ via `ObterGeoJSONFeaturePorIBGE6` e `ConstruirGeoJSONPorIBGE6`; camadas pontuais (`hospitais_sus_pe.geojson`, `escolas_pe.geojson`, `ies_campus_pe.geojson`) são servidas via `/data/geojson/:arquivo`.
- **Rotas Principais** (registradas nos prefixos `/api`, `/`, `/app/aurora_municipios/api` e `/app/aurora_municipios`):
  - **Municípios / Ficha**: `/municipios/filtros`, `/municipios/metadados`, `/municipios/data`, `/municipios/mapa_indicador`, `/municipios/resumo/{capag,aguas,cozinhas,estradas,habitacao,obras,creches}` (espelhadas em `/ficha/*`).
  - **Regiões**: `/regioes/filtros` (retorna `tipos`, `categorias` para 13 regionalizações, incluindo `rede_imediata` e `rede_regional`, `regioes`, `consorcios`), `/regioes/data` (aceita `{tipo, valor, rd, consorcio}`), `/regioes/mapa-regionalizacao` (`GET ?tipo=<key>` retorna mapa `ibge6 -> categoria` cacheado).
  - **Pernambuco em Rede (`handlers/redes.go`)**: `/redes/{resumo,municipios,municipio/:ibge6,fluxos,aderencia,educacao_superior_areas,recorte,comparar_divisoes,ficha_rede}`.
  - **Economia Regional (`handlers/economia_regional.go`)**: `/economia_regional/{filtros,resumo,mapa,serie}`.
  - **UFs & Dados Estáticos**: `/ufs/{filtros,data,fiscal,ranking,metadados}`, `/data/json/:arquivo`, `/data/geojson/:arquivo`.
  - **NTs & Sobre (`handlers/conteudo.go`)**: `/nts/catalogo`, `/nts/:arquivo`, `/sobre/equipe` (lidos dinamicamente de `AURORA_DATA_DIR/{NTs,sobre}` ou `data/{NTs,sobre}`, com planilhas `nts_catalogo.csv` e `sobre_equipe.csv`).
  - **Gastos Estaduais (e-Fisco)**: `/gastos-estaduais/{filtros,resumo,mapa,municipio/:ibge6,detalhamento}` (`handlers/gastos_estaduais.go` sobre `v_efisco_bridge`, `v_efisco_dim_credor` e `v_efisco_liquidacao` via `AURORA_PARQUET_DIR` ou `data/parquet/`).
  - **IA & Saúde**: `/aurora/perguntar`, `/health`.
- **Convenções de Payload JSON**:
  - Chaves principais em `snake_case` (`demografia_rd`, `indicadores_rd`, `fiscais_rd`, `regic_rd`, `fluxos_pe`, `geojson_pe`, `geojson_rd`, `iniciativas_rd`).
  - Identificador municipal canônico: `ibge6` (6 dígitos) com fallback por nome normalizado.

## 2. Decisões e Armadilhas Resolvidas
- **ETL vs. Backend (`AGENTS.md`)**: ETLs rodam exclusivamente em R no repositório `aurora-etl` (Camada Gold em `C:/dados/aurora`, montada em `/app/data` no Docker).
- **Schema enxuto da Camada Gold**:
  - `df_indicadores.parquet` (`146.129 × 14`) não contém mais `grupo` nem textos longos de metadados; esses campos foram isolados em `metadados_indicadores_mun.parquet` (`v_metadados_mun`) e `metadados_indicadores_mun.json`. Queries que precisem de `grupo` (ex.: `handlers/aurora.go`) devem fazer `LEFT JOIN v_metadados_mun` por `LOWER(sigla_indicador)`.
  - `df_demografia_pe.parquet` (`185 × 21`) não possui mais `geojson_feature`; nunca consultar `geojson_feature` em `v_demografia` (`base.go`, `ficha.go`, `regioes.go` já usam o índice em memória por `ibge6`).
- **Compilação Windows vs. Docker**: `go build` e `go test` locais no Windows falham ao linkar `libduckdb.a` com MinGW GCC 16.1.0 (`__emutls_v._ZSt11__once_call`). Validar Go com `go vet ./...` (e JS com `node --check`) e compilar/testar o binário via `Dockerfile` (`aurora_municipios_teste:local`).
- **Regionalizações em `regioes.go`**: todas as 13 regionalizações (`rd`, `consorcio`, `regiao_de_saude`, `gerencia_regional_de_educacao`, `rede_imediata`, `rede_regional`, `regiao_fiscal`, `macrorregiao`, `mesorregiao`, `microrregiao`, `bioma`, `aridez`, `hierarquia_regic`) são servidas dinamicamente a partir de `v_demografia`, `data/consorcios_pe.json` e bases do estudo Pernambuco em Rede.
- **Parsing pt-BR e tipos no JS (`regioes.js` / `ficha.js`)**: valores vindos do DuckDB podem ser strings com vírgula decimal ou `'NaN'` (ex.: `indice_acessibilidade_from` em `regic_pe_main.parquet` é `NaN` para os 185 municípios; `regioes.js` filtra apenas indicadores REGIC válidos e usa `d.ibge6 || d.ibge6_clean`).
- **Camadas GeoJSON no MapLibre (`regioes.js`)**: `mananciais_pernambuco.geojson` é `Point` (exige layer `circle`, não `fill`/`line`); `toggleCamadaTerritorialRegioes` deve aguardar `mapa.once('idle', ...)` quando `!mapa.isStyleLoaded()`.

## 3. Pendências Atuais
- **REGIC Acessibilidade no ETL (`regic_pe_main.parquet`)**: colunas `acessibilidade_from`, `acessibilidade_to`, `indice_acessibilidade_from` e `indice_acessibilidade_to` estão zeradas/`NaN` para todos os 185 municípios; caso precisem ser exibidas no Mapa 1, requer ajuste no pipeline R em `aurora-etl`.
- **Otimização opcional de payload em `/regioes/data`**: `geojson_pe` (185 feições) e `regic_rd` são reenviados a cada troca de regionalização; avaliar cache no frontend ou endpoint dedicado estático se houver nova demanda de latência.
