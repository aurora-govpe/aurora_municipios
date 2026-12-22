# Aurora Municípios — Contexto do Backend Go

- **Habitação territorial** em `handlers/habitacao_h3.go`. A consulta `GET /api/habitacao/h3?parte=resumo` entrega pontos com quintil, municípios, quintis e cobertura por fonte quando disponível. Com `parte=hexagonos`, retorna atributos por ID textual. Sem parâmetro, mantém a resposta completa. Cada parte tem cache de JSON em memória por processo, revalidado por caminho, tamanho e data de modificação dos arquivos de origem. A geometria continua separada em `renda_h3_res8_pe.geojson`.
- **Fichas Municipais (`handlers/ficha.go`):** `PostFichaData` aplica `TRIM` na busca do município, retorna `"municipio": munReal` no payload e filtra `v_emendas` por `MAX(TRY_CAST(ano AS INTEGER))` (com fallback seguro caso não haja coluna/valor de ano), garantindo isolamento por município e ano mais recente mesmo em caso de fallback para `dados_emendas.parquet`.

> Regras fixas (ETL em `aurora-etl`, Directory Junction `data/`, 4 prefixos de rota, `go vet`, armadilhas de schema): ver `AGENTS.md` e `.agents/skills/aurora-municipios/references/backend-go.md`.
> Regras de extração/rateio do e-Fisco: ver `aurora-etl_contexto_execucao_regionalizada.md` (hardlink).

## 1. Views, GeoJSON e Endpoints Atuais

- **Notas técnicas e Relatórios** em `handlers/conteudo.go`. `GetNTsCatalogo` lê `nts_catalogo.csv` e descobre automaticamente arquivos `NT*.html` e `REL*.html` em `data/NTs/`. Para os HTMLs externos, `GetNTArquivo` normaliza na resposta as quebras de linha indevidas nas strings de compartilhamento de figuras e PDFs do compilador antigo. A correção de origem está em `aurora_apresentacoes_nts/python/compilar_nt.py`. Reavaliar a compatibilidade após a republicação das notas. Nenhuma gravação em `data/NTs`.
- **Views DuckDB em RAM:** `handlers.InitData()` (`v_indicadores` [146.129 × 14], `v_metadados_mun`, `v_demografia` [185 × 21], `v_fiscais`, `v_regic`, `v_fluxos`, `v_efisco_bridge`, `v_efisco_dim_credor`, `v_efisco_liquidacao`), `handlers.InitRedesData()` (*Pernambuco em Rede*) e `handlers.InitEconomiaRegionalData()` (`v_eco_base_rd_setor`, `v_eco_ql_rd`, `v_eco_hhi_rd`, `v_eco_shift_share_rd`, `v_eco_complementares_rd`).
- **GeoJSON:** `empresas_municipios_pe.geojson` (185 feições indexadas em RAM por `ibge6`); pontuais e nacionais via `/data/geojson/:arquivo` (`hospitais_sus_pe.geojson`, `escolas_pe.geojson`, `ies_campus_pe.geojson`, `ufs_brasil.geojson` usado pelo recorte `Brasil (UFs)` da aba Mapas).
- **Municípios / Ficha** (espelhadas em `/ficha/*`): `/municipios/{filtros,metadados,data,mapa_indicador}`, `/municipios/resumo/{capag,aguas,cozinhas,estradas,habitacao,obras,creches}`. `GetFichaMetadados` injeta dinamicamente os 11 indicadores de `Economia Regional (RD)` via `anexarMetadadosEconomiaRegional`.
- **Regiões (`handlers/regioes.go`):** `/regioes/{filtros,data,resumo,regic-base,regic-fluxos,mapa-indicador,matriz,mapa-regionalizacao}` (carga programática via `/regioes/resumo` + lazy loading por seção; `/regioes/data` mantido para retrocompatibilidade).
- **Pernambuco em Rede (`handlers/redes.go`):** `/redes/{resumo,municipios,municipio/:ibge6,fluxos,aderencia,educacao_superior_areas,recorte,comparar_divisoes,ficha_rede}`.
- **Economia Regional (`handlers/economia_regional.go`, `handlers/economia_regional_diagnostico.go`):** `/economia-regional/{filtros,rd,resumo-rd,mapa,comparar}`; carrega `perfis_estruturais_12_rds.json` e `templates_diagnostico_dinamico.json` via `AURORA_DATA_DIR/json/`, `data/json/` ou `C:/dados/aurora/json/`, preenchendo `"orientacoes"` (Blocos A e B) com formatação pt-BR e tratamento de `NULL`/`NaN` para `"n.d."`.
- **UFs e Conteúdo:** `/ufs/{filtros,data,fiscal,ranking,metadados}`, `/data/json/:arquivo`, `/data/geojson/:arquivo`, `/nts/catalogo`, `/nts/:arquivo`, `/sobre/equipe`, `/aurora/perguntar`, `/health` (`nts_catalogo.csv` e `sobre_equipe.csv` lidos de `AURORA_DATA_DIR/{NTs,sobre}`).
- **Gastos Estaduais (`handlers/gastos_estaduais.go`):** `/gastos-estaduais/{filtros,resumo,mapa,municipio/:ibge6,efeito-economico,detalhamento}`.

## 2. Contrato de Consumo — e-Fisco (`handlers/gastos_estaduais.go`)
- **Mapas, rankings e totais municipais:** filtrar `is_regionalizado = 1` (em PE: `SUBSTR(ibge6_repasse, 1, 2) = '26'`) e agrupar por `ibge6_repasse` / `municipio_repasse`.
- **Total estadual e efeito econômico:** usar base completa em `v_efisco_bridge` agrupando por `origem_estabelecimento`, `uf_credor_clean`, `municipio_credor` e `criterio_regionalizacao` (`/gastos-estaduais/efeito-economico`).
- **Prevenção de duplicação N:N:** totais, `COUNT(DISTINCT chave_convenio)`, mapa e efeito econômico consultam `v_efisco_bridge` quando não há filtros exclusivos de `v_efisco_liquidacao` (`sg_ugc`, `fonte_agregada`, `fonterecur_cd`, `gposubcad_nm`).
- **Retornos específicos:** `PostGastosEstaduaisResumo` retorna `valor_regionalizado`, `pct_regionalizado`, `pct_nao_regionalizado` e `tematico_secretarias` (`SECULT`, `SETUR`, `SECTI`, `SEDUH` por modalidade + Top 10 municípios); `PostGastosEstaduaisMapa` e `GetGastosEstaduaisMunicipio` retornam `valor_emendas` e `pct_emendas` (filtro `LOWER(CAST(gposubcad_nm AS VARCHAR)) LIKE '%emenda%'`).

## 3. Pendências Atuais
- **REGIC acessibilidade (`regic_pe_main.parquet`):** colunas `acessibilidade_*` e `indice_acessibilidade_*` estão zeradas/`NaN` nos 185 municípios; requer correção no `aurora-etl`.
- **Docker / Testes CGO:** rodar `go test -v ./handlers -run TestEconomiaRegionalOrientacoesTodasRDs` no container Linux (no Windows o link CGO de `libduckdb.a` via MinGW falha).
- **Conferência documental:** confirmar se `tematico_secretarias` já inclui `SEE`/`SES`/`Demais Temas` e a divergência de 567 linhas em `origem_estabelecimento` no ETL.
