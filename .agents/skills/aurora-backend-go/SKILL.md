---
name: aurora-backend-go
description: >-
  Padrões de backend Go, registro de rotas Gin, convenções de payload JSON,
  configuração via variáveis de ambiente e armadilhas de schema DuckDB/Parquet
  (incluindo e-Fisco, REGIC e GeoJSON em RAM) no projeto Aurora Municípios.
  Use ao criar ou alterar handlers em handlers/, main.go ou consultas SQL/DuckDB.
---

# Padrão de Backend Go & DuckDB — Aurora Municípios

Antes de implementar ou alterar endpoints, consulte também
`.antigravity/knowledge/aurora_municipios_contexto_backend.md` para conferir as
rotas, views e pendências atuais.

## 1. Arquitetura e Organização
- **Servidor HTTP:** Go + Gin (`gzip` nativo) em `main.go` e `handlers/`.
- **Motor Analítico:** DuckDB em RAM (`sql.Open("duckdb", "")`) carregando views/tabelas de `data/parquet/` via `handlers.InitData()` e `handlers.InitRedesData()`.
- **Persistência de Sistema:** `data/aurora_system.sqlite` (WAL + `busy_timeout=5000`) para cache de IA e auditoria.
- **Separação de Repositórios:** ETLs rodam exclusivamente em R no repositório `aurora-etl`. Nunca adicione scripts de ETL (R, Python, etc.) em `aurora_municipios`.
- **Link Simbólico `data/`:** localmente no Windows, `data/` é uma **Directory Junction** para `C:\dados\aurora` (emulando o volume `/app/data` no Docker). Nunca copie ou sincronize arquivos manualmente para `data/`; arquivos ausentes devem ser gerados pelo `aurora-etl` diretamente em `C:\dados\aurora` (`json/`, `geojson/`, `parquet/`).

## 2. Configuração Dinâmica e Segurança de Caminhos
- **Nunca** faça hardcode de caminhos locais absolutos (ex.: `C:\Users\...`) nem de listas estáticas de metadados.
- Use caminhos relativos ao projeto/executável ou variáveis de ambiente (`os.Getenv`), como `AURORA_DATA_DIR` e `AURORA_PARQUET_DIR` (com fallback para `data/` e `data/parquet/`).
- Carregue metadados dinamicamente a partir dos arquivos de configuração, planilhas (`nts_catalogo.csv`, `sobre_equipe.csv`), banco ou schemas.

## 3. Rotas e Convenções de Payload JSON
- **Prefixos de Rota (`main.go`):** registrar nos 4 prefixos padrão: `/api`, `/`, `/app/aurora_municipios/api` e `/app/aurora_municipios`.
- **Chaves JSON:** usar `snake_case` nas chaves principais (ex.: `demografia_rd`, `indicadores_rd`, `fiscais_rd`, `regic_rd`, `fluxos_pe`, `geojson_pe`, `geojson_rd`, `iniciativas_rd`).
- **Identificador Municipal Canônico:** `ibge6` (6 dígitos), com fallback por nome normalizado quando necessário.

## 4. Armadilhas de Schema DuckDB / Parquet / GeoJSON
- **`v_indicadores` (`df_indicadores.parquet`):** não contém `grupo` nem textos longos de metadados. Queries que precisem de `grupo` (ex.: `handlers/aurora.go`) devem fazer `LEFT JOIN v_metadados_mun` por `LOWER(sigla_indicador)`.
- **`v_demografia` (`df_demografia_pe.parquet`):** não possui coluna `geojson_feature`. Nunca consulte `geojson_feature` em `v_demografia`; use o índice em memória `GeoJSONFeaturesByIBGE6` via `ObterGeoJSONFeaturePorIBGE6` / `ConstruirGeoJSONPorIBGE6` (`handlers/base.go`).
- **e-Fisco (`handlers/gastos_estaduais.go`):**
  - Escopo oficial da base: Modalidades `40`, `41`, `50`, `70` (incl. `71`) e `90` e Grupos de Despesa `3`, `4` e `5` (removidos outros Poderes, encargos, fundo previdenciário, diárias/folha e Mod. 90 municipal).
  - Regionalização municipal: filtrar `is_regionalizado = 1` em `v_efisco_bridge` (inclui `40, 41, 50, 70` e parcelas regionalizáveis da `90`: Hospitais, Mães de PE e CTM); para efeito econômico (retenção vs. vazamento), usar `origem_estabelecimento`, `uf_credor_clean`, `municipio_credor` e `criterio_regionalizacao`. Ver `.antigravity/knowledge/gastos_estaduais_regionalizacao.md`.
  - Filtros múltiplos: `GastosEstaduaisRequest` aceita slices (`anos`, `modalidades`, `sg_ugcs`, `fontes_agregadas`, `fontes`) via `IN (?, ...)` parametrizado; `v_efisco_bridge` **não** contém `sg_ugc`, `fonte_agregada`, `fonterecur_cd` nem `gposubcad_nm` (que exigem `v_efisco_liquidacao`).
  - Ao cruzar com `v_efisco_dim_credor`, usar CTE `dim_doc` deduplicada por `nu_documento_credor` para evitar multiplicação N:N de valores.
- **`v_pcp` (`df_pcp.parquet`):** usa `cod_ibge` (não `ibge6`) para gerar `ibge6_clean` em `handlers/base.go`.
- **REGIC (`regic_pe_main.parquet`):** colunas `acessibilidade_from`, `acessibilidade_to`, `indice_acessibilidade_from` e `indice_acessibilidade_to` estão zeradas/`NaN` para os 185 municípios; não depender delas sem ajuste prévio no `aurora-etl`.
