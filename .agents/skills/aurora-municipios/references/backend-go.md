# Backend Go & DuckDB — Aurora Municípios

Antes de alterar endpoints, consulte `.antigravity/knowledge/aurora_municipios_contexto_backend.md`.

## 1. Arquitetura e Separação
- **HTTP:** Go + Gin (`gzip` nativo) em `main.go` e `handlers/`.
- **Analítico:** DuckDB em RAM (`sql.Open("duckdb", "")`) carregando views/tabelas de `data/parquet/` via `handlers.InitData()` e `handlers.InitRedesData()`.
- **Sistema:** `data/aurora_system.sqlite` (WAL + `busy_timeout=5000`) para cache de IA e auditoria.
- **ETLs:** rodam exclusivamente em R no repositório `aurora-etl`. Não adicione scripts de ETL (R, Python etc.) em `aurora_municipios`.
- **`data/` no Windows:** é uma **Directory Junction** para `C:\dados\aurora` (emulando `/app/data` no Docker). Não copie nem sincronize arquivos manualmente para `data/`; arquivos ausentes devem ser gerados pelo `aurora-etl` em `C:\dados\aurora` (`json/`, `geojson/`, `parquet/`).

## 2. Caminhos e Configuração Dinâmica
- Nunca use caminhos locais absolutos (`C:\Users\...`) nem listas estáticas de metadados.
- Use caminhos relativos ou variáveis de ambiente (`os.Getenv`), como `AURORA_DATA_DIR` e `AURORA_PARQUET_DIR` (fallback: `data/` e `data/parquet/`).
- Carregue metadados dinamicamente de configs, CSVs (`nts_catalogo.csv`, `sobre_equipe.csv`), banco ou schemas.

## 3. Rotas e Payload JSON
- **4 prefixos obrigatórios (`main.go`):** `/api`, `/`, `/app/aurora_municipios/api` e `/app/aurora_municipios`.
- **Chaves JSON principais:** `snake_case` (`demografia_rd`, `indicadores_rd`, `fiscais_rd`, `regic_rd`, `fluxos_pe`, `geojson_pe`, `geojson_rd`, `iniciativas_rd`).
- **Identificador municipal canônico:** `ibge6` (6 dígitos), com fallback por nome normalizado quando necessário.

## 4. Armadilhas DuckDB / Parquet / GeoJSON
- **`v_indicadores` (`df_indicadores.parquet`):** não tem `grupo` nem textos longos de metadados. Para obter `grupo` (ex.: `handlers/aurora.go`), faça `LEFT JOIN v_metadados_mun` por `LOWER(sigla_indicador)`.
- **`v_demografia` (`df_demografia_pe.parquet`):** não tem coluna `geojson_feature`. Use o índice em RAM `GeoJSONFeaturesByIBGE6` via `ObterGeoJSONFeaturePorIBGE6` / `ConstruirGeoJSONPorIBGE6` (`handlers/base.go`).
- **e-Fisco (`handlers/gastos_estaduais.go`):**
  - Escopo oficial: Modalidades `40`, `41`, `50`, `70` (incl. `71`) e `90`; Grupos de Despesa `3`, `4` e `5` (excluídos outros Poderes, encargos, fundo previdenciário, diárias/folha e Mod. 90 municipal).
  - **Regionalização municipal e ótica econômica:** mapas e rankings filtram `is_regionalizado = 1` em `v_efisco_bridge` (`40, 41, 50, 70` e parcelas regionalizáveis da `90`: Hospitais, De-Para Ação/Credor Tricentenário, Mães de PE, CTM e Chapéu de Palha). Total estadual e Efeito Econômico usam toda a base via `origem_estabelecimento` (`PE`, `Fora de PE`, `Não identificado`), `uf_credor_clean`, `municipio_credor` e `criterio_regionalizacao`. Ver `.antigravity/knowledge/aurora_municipios_contexto_backend.md` e `.antigravity/knowledge/aurora-etl_contexto_execucao_regionalizada.md`.
  - Filtros múltiplos: `GastosEstaduaisRequest` aceita slices (`anos`, `modalidades`, `sg_ugcs`, `fontes_agregadas`, `fontes`) via `IN (?, ...)` parametrizado. `v_efisco_bridge` **não** contém `sg_ugc`, `fonte_agregada`, `fonterecur_cd` nem `gposubcad_nm` (exigem `v_efisco_liquidacao`).
  - Join com `v_efisco_dim_credor`: use CTE `dim_doc` deduplicada por `nu_documento_credor` para evitar multiplicação N:N.
- **`v_pcp` (`df_pcp.parquet`):** usa `cod_ibge` (não `ibge6`) para gerar `ibge6_clean` em `handlers/base.go`.
- **REGIC (`regic_pe_main.parquet`):** `acessibilidade_from`, `acessibilidade_to`, `indice_acessibilidade_from` e `indice_acessibilidade_to` estão zeradas/`NaN` para os 185 municípios; não dependa delas sem ajuste no `aurora-etl`.