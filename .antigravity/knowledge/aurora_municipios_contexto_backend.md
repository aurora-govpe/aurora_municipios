# Aurora Municípios — Contexto do Backend Go

- **Habitação territorial** em `handlers/habitacao_h3.go`. A consulta `GET /api/habitacao/h3?parte=resumo` entrega pontos com quintil, municípios, quintis e cobertura por fonte quando disponível. Com `parte=hexagonos`, retorna atributos por ID textual. Sem parâmetro, mantém a resposta completa. Cada parte tem cache de JSON em memória por processo, revalidado por caminho, tamanho e data de modificação dos arquivos de origem. A geometria continua separada em `renda_h3_res8_pe.geojson`.

> Regras fixas (ETL em `aurora-etl`, Directory Junction `data/`, 4 prefixos de rota, `go vet`, armadilhas de schema): ver `AGENTS.md` e `.agents/skills/aurora-municipios/references/backend-go.md`.
> Regras de extração/rateio do e-Fisco: ver `aurora-etl_contexto_execucao_regionalizada.md` (hardlink).

## 1. Views, GeoJSON e Endpoints Atuais

- **Notas técnicas** em `handlers/conteudo.go`. Para os HTMLs externos, `GetNTArquivo` normaliza na resposta as quebras de linha indevidas nas strings de compartilhamento de figuras e PDFs do compilador antigo. A correção de origem está em `aurora_apresentacoes_nts/python/compilar_nt.py`. Reavaliar a compatibilidade após a republicação das notas. Nenhuma gravação em `data/NTs`.
- **Views DuckDB em RAM:** `handlers.InitData()` (`v_indicadores` [146.129 × 14], `v_metadados_mun`, `v_demografia` [185 × 21], `v_fiscais`, `v_regic`, `v_fluxos`, `v_efisco_bridge`, `v_efisco_dim_credor`, `v_efisco_liquidacao`) e `handlers.InitRedesData()` (*Pernambuco em Rede*: municípios, fluxos OD, aderência 27×27, educação superior por área e resumo estadual).
- **GeoJSON:** `empresas_municipios_pe.geojson` (185 feições indexadas em RAM por `ibge6`); pontuais via `/data/geojson/:arquivo` (`hospitais_sus_pe.geojson`, `escolas_pe.geojson`, `ies_campus_pe.geojson`).
- **Municípios / Ficha** (espelhadas em `/ficha/*`): `/municipios/{filtros,metadados,data,mapa_indicador}`, `/municipios/resumo/{capag,aguas,cozinhas,estradas,habitacao,obras,creches}`.
- **Regiões:** `/regioes/{filtros,data,mapa-regionalizacao}` (13 regionalizações dinâmicas via `v_demografia`, `data/consorcios_pe.json` e base Pernambuco em Rede: `rd`, `consorcio`, `regiao_de_saude`, `gerencia_regional_de_educacao`, `rede_imediata`, `rede_regional`, `regiao_fiscal`, `macrorregiao`, `mesorregiao`, `microrregiao`, `bioma`, `aridez`, `hierarquia_regic`). *(Nota: confirmar se `/regioes/resumo` também existe em `main.go`.)*
- **Pernambuco em Rede (`handlers/redes.go`):** `/redes/{resumo,municipios,municipio/:ibge6,fluxos,aderencia,educacao_superior_areas,recorte,comparar_divisoes,ficha_rede}`.
- **Economia Regional (`handlers/economia_regional.go`):** `/economia_regional/{filtros,resumo,mapa,serie}`.
- **UFs e Conteúdo:** `/ufs/{filtros,data,fiscal,ranking,metadados}`, `/data/json/:arquivo`, `/data/geojson/:arquivo`, `/nts/catalogo`, `/nts/:arquivo`, `/sobre/equipe`, `/aurora/perguntar`, `/health` (`nts_catalogo.csv` e `sobre_equipe.csv` lidos de `AURORA_DATA_DIR/{NTs,sobre}`).
- **Gastos Estaduais (`handlers/gastos_estaduais.go`):** `/gastos-estaduais/{filtros,resumo,mapa,municipio/:ibge6,efeito-economico,detalhamento}`.

## 2. Contrato de Consumo — e-Fisco (`handlers/gastos_estaduais.go`)
- **Mapas, rankings e totais municipais:** filtrar `is_regionalizado = 1` (em PE: `SUBSTR(ibge6_repasse, 1, 2) = '26'`) e agrupar por `ibge6_repasse` / `municipio_repasse`.
- **Total estadual e efeito econômico:** usar base completa em `v_efisco_bridge` agrupando por `origem_estabelecimento`, `uf_credor_clean`, `municipio_credor` e `criterio_regionalizacao` (`/gastos-estaduais/efeito-economico`).
- **Prevenção de duplicação N:N:** totais, `COUNT(DISTINCT chave_convenio)`, mapa e efeito econômico consultam `v_efisco_bridge` quando não há filtros exclusivos de `v_efisco_liquidacao` (`sg_ugc`, `fonte_agregada`, `fonterecur_cd`, `gposubcad_nm`).
- **Retornos específicos:** `PostGastosEstaduaisResumo` retorna `valor_regionalizado`, `pct_regionalizado`, `pct_nao_regionalizado` e `tematico_secretarias` (`SECULT`, `SETUR`, `SECTI`, `SEDUH` por modalidade + Top 10 municípios); `PostGastosEstaduaisMapa` e `GetGastosEstaduaisMunicipio` retornam `valor_emendas` e `pct_emendas` (filtro `LOWER(CAST(gposubcad_nm AS VARCHAR)) LIKE '%emenda%'`).

## 3. Pendências Atuais
- **REGIC acessibilidade (`regic_pe_main.parquet`):** colunas `acessibilidade_*` e `indice_acessibilidade_*` estão zeradas/`NaN` nos 185 municípios; requer correção no `aurora-etl`.
- **Payload `/regioes/data`:** `geojson_pe` (185 feições) e `regic_rd` são reenviados a cada troca de regionalização; avaliar cache no frontend ou endpoint estático.
- **Conferência documental:** checar no código se `/regioes/resumo` existe, se `tematico_secretarias` já inclui `SEE`/`SES`/`Demais Temas` e a divergência de 567 linhas em `origem_estabelecimento` no ETL.
