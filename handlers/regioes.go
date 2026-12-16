package handlers

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

var (
	cacheRegioesMutex       sync.RWMutex
	cacheRegioesData        = make(map[string]gin.H)
	cacheRegioesResumo      = make(map[string]gin.H)
	cacheRegioesMapaInd     = make(map[string]gin.H)
	cacheRegioesMatriz      = make(map[string]gin.H)
	cacheRegioesMapaReg     = make(map[string]gin.H)

	consorciosPEOnce sync.Once
	consorciosPEList []ConsorcioItem
)

type ConsorcioItem struct {
	Consorcio            string `json:"consorcio"`
	SiglaConsorcio       string `json:"sigla_consorcio"`
	MunicipioConsorciado string `json:"municipio_consorciado"`
	CodMunicipioIBGE     int64  `json:"cod_municipio_ibge"`
	Descricao            string `json:"descricao"`
}

type RegioesDataRequest struct {
	RD        string `json:"rd"`
	Tipo      string `json:"tipo"`      // "rd", "consorcio", "regiao_de_saude", etc.
	Consorcio string `json:"consorcio"` // nome do consórcio (retrocompatibilidade)
	Valor     string `json:"valor"`     // nome da categoria selecionada
}

type RegionalizacaoDef struct {
	Key    string `json:"key"`
	Label  string `json:"label"`
	Icon   string `json:"icon"`
	Column string `json:"-"`
}

// RegionalizacoesDisponiveis define todos os recortes territoriais suportados a partir de v_demografia e consorcios
var RegionalizacoesDisponiveis = []RegionalizacaoDef{
	{Key: "rd", Label: "Região de Desenvolvimento (RD)", Icon: "fa-layer-group", Column: "regiao_de_desenvolvimento"},
	{Key: "consorcio", Label: "Consórcios Intermunicipais", Icon: "fa-handshake", Column: ""},
	{Key: "regiao_de_saude", Label: "Região de Saúde (GERES)", Icon: "fa-heart-pulse", Column: "regiao_de_saude"},
	{Key: "gerencia_regional_de_educacao", Label: "Gerência Reg. de Educação (GRE)", Icon: "fa-graduation-cap", Column: "gerencia_regional_de_educacao"},
	{Key: "regiao_fiscal", Label: "Região Fiscal", Icon: "fa-building-columns", Column: "regiao_fiscal"},
	{Key: "macrorregiao", Label: "Macrorregião Estadual", Icon: "fa-globe", Column: `"Macrorregião"`},
	{Key: "mesorregiao", Label: "Mesorregião (IBGE)", Icon: "fa-map", Column: `"Mesorregião"`},
	{Key: "microrregiao", Label: "Microrregião (IBGE)", Icon: "fa-map-pin", Column: `"Microrregião"`},
	{Key: "bioma", Label: "Bioma Predominante", Icon: "fa-leaf", Column: "bioma"},
	{Key: "aridez", Label: "Semiárido / Aridez", Icon: "fa-sun", Column: "aridez"},
	{Key: "hierarquia_regic", Label: "Hierarquia Urbana (REGIC)", Icon: "fa-diagram-project", Column: "hierarquia_regic"},
	{Key: "rede_imediata", Label: "Rede Urbana Imediata (REGIC)", Icon: "fa-network-wired", Column: "rede_imediata"},
	{Key: "rede_regional", Label: "Rede Urbana Regional (REGIC)", Icon: "fa-share-nodes", Column: "rede_regional"},
}

func buscarRegionalizacaoDef(tipo string) (RegionalizacaoDef, bool) {
	t := strings.ToLower(strings.TrimSpace(tipo))
	if t == "" {
		t = "rd"
	}
	for _, r := range RegionalizacoesDisponiveis {
		if r.Key == t {
			return r, true
		}
	}
	return RegionalizacoesDisponiveis[0], false
}

var RegioesPadraoPE = []string{
	"Agreste Central",
	"Agreste Meridional",
	"Agreste Setentrional",
	"Mata Norte",
	"Mata Sul",
	"Metropolitana",
	"Sertão Central",
	"Sertão de Itaparica",
	"Sertão do Araripe",
	"Sertão do Moxotó",
	"Sertão do Pajeú",
	"Sertão do São Francisco",
}

func carregarConsorciosPE() []ConsorcioItem {
	consorciosPEOnce.Do(func() {
		raw, err := readFileFromPaths(
			"data/json/consorcios_pe.json",
			"data/consorcios_pe.json",
			"app_aurora_municipios/data/consorcios_pe.json",
		)
		if err == nil {
			_ = json.Unmarshal(raw, &consorciosPEList)
		} else {
			log.Printf("⚠️ Erro ao carregar consorcios_pe.json: %v", err)
		}
	})
	return consorciosPEList
}

// GetRegioesFiltros retorna a lista de Regiões de Desenvolvimento (RD), Consórcios e demais regionalizações
func GetRegioesFiltros(c *gin.Context) {
	categorias := make(map[string][]string)

	for _, regDef := range RegionalizacoesDisponiveis {
		if regDef.Column == "" {
			continue
		}
		tableName := "v_demografia"
		if regDef.Key == "rede_imediata" || regDef.Key == "rede_regional" {
			if !redesTablesReady {
				continue
			}
			tableName = "v_redes_particao"
		}
		q := fmt.Sprintf(
			"SELECT DISTINCT CAST(%s AS VARCHAR) AS val FROM %s WHERE %s IS NOT NULL AND TRIM(CAST(%s AS VARCHAR)) != '' ORDER BY val ASC",
			regDef.Column, tableName, regDef.Column, regDef.Column,
		)
		rows, err := DuckDB.Query(q)
		var vals []string
		if err == nil {
			for rows.Next() {
				var v string
				if err := rows.Scan(&v); err == nil {
					v = strings.TrimSpace(v)
					if v != "" {
						vals = append(vals, v)
					}
				}
			}
			rows.Close()
		}
		if regDef.Key == "rd" && len(vals) == 0 {
			vals = RegioesPadraoPE
		}
		categorias[regDef.Key] = vals
	}

	// Consórcios únicos
	consorciosData := carregarConsorciosPE()
	consorciosMap := make(map[string]bool)
	var consorciosLista []string
	for _, it := range consorciosData {
		nome := strings.TrimSpace(it.Consorcio)
		if nome != "" && !consorciosMap[nome] {
			consorciosMap[nome] = true
			consorciosLista = append(consorciosLista, nome)
		}
	}
	categorias["consorcio"] = consorciosLista

	c.JSON(http.StatusOK, gin.H{
		"regioes":    categorias["rd"],
		"consorcios": consorciosLista,
		"tipos":      RegionalizacoesDisponiveis,
		"categorias": categorias,
	})
}

// PostRegioesData retorna os dados agregados para qualquer recorte regional (RD, Consórcio, GERES, GRE, Bioma, etc.)
func PostRegioesData(c *gin.Context) {
	var req RegioesDataRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		req.RD = "Agreste Central"
	}

	regDef, found := buscarRegionalizacaoDef(req.Tipo)
	if !found && strings.TrimSpace(req.Tipo) != "" {
		regDef = RegionalizacoesDisponiveis[0]
	}

	isConsorcio := regDef.Key == "consorcio"
	nomeAgrupamento := strings.TrimSpace(req.Valor)
	if nomeAgrupamento == "" && isConsorcio && strings.TrimSpace(req.Consorcio) != "" {
		nomeAgrupamento = strings.TrimSpace(req.Consorcio)
	}
	if nomeAgrupamento == "" {
		nomeAgrupamento = strings.TrimSpace(req.RD)
	}
	if nomeAgrupamento == "" {
		if isConsorcio {
			nomeAgrupamento = "CONIAPE – Consórcio Público Intermunicipal do Agreste Pernambucano e Fronteiras"
		} else {
			nomeAgrupamento = "Agreste Central"
		}
	}

	cacheKey := fmt.Sprintf("%s:%s", regDef.Key, nomeAgrupamento)
	log.Printf("[Regiões] Solicitado tipo='%s', agrupamento='%s'", regDef.Key, nomeAgrupamento)

	// Verifica cache em memória
	cacheRegioesMutex.RLock()
	if cached, ok := cacheRegioesData[cacheKey]; ok {
		cacheRegioesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRegioesMutex.RUnlock()

	var munsRDIbge6 []string

	// Helper para IN clause
	makePlaceholders := func(n int) string {
		if n <= 0 {
			return "''"
		}
		ph := make([]string, n)
		for i := 0; i < n; i++ {
			ph[i] = "?"
		}
		return strings.Join(ph, ", ")
	}

	makeArgs := func(list []string) []interface{} {
		args := make([]interface{}, len(list))
		for i, v := range list {
			args[i] = v
		}
		return args
	}

	if isConsorcio {
		// Busca municípios consorciados
		consorciosData := carregarConsorciosPE()
		var ibgesConsorcio []string
		for _, it := range consorciosData {
			if strings.EqualFold(it.Consorcio, nomeAgrupamento) ||
				(it.SiglaConsorcio != "" && strings.EqualFold(it.SiglaConsorcio, nomeAgrupamento)) ||
				strings.Contains(strings.ToLower(it.Consorcio), strings.ToLower(nomeAgrupamento)) {
				ibgeStr := fmt.Sprintf("%d", it.CodMunicipioIBGE)
				if len(ibgeStr) >= 6 {
					ibgesConsorcio = append(ibgesConsorcio, ibgeStr[:6])
				}
			}
		}

		if len(ibgesConsorcio) > 0 {
			queryMun := fmt.Sprintf(`
				SELECT ibge6_clean
				FROM v_demografia
				WHERE ibge6_clean IN (%s)
			`, makePlaceholders(len(ibgesConsorcio)))

			rowsRD, err := DuckDB.Query(queryMun, makeArgs(ibgesConsorcio)...)
			if err == nil {
				for rowsRD.Next() {
					var ibge string
					if err := rowsRD.Scan(&ibge); err == nil && ibge != "" {
						munsRDIbge6 = append(munsRDIbge6, ibge)
					}
				}
			rowsRD.Close()
			}
		}
	} else if (regDef.Key == "rede_imediata" || regDef.Key == "rede_regional") && redesTablesReady {
		queryCol := fmt.Sprintf(`
			SELECT ibge6_clean
			FROM v_redes_particao
			WHERE TRIM(CAST(%s AS VARCHAR)) = ?
		`, regDef.Column)
		rowsRD, err := DuckDB.Query(queryCol, nomeAgrupamento)
		if err == nil {
			for rowsRD.Next() {
				var ibge string
				if err := rowsRD.Scan(&ibge); err == nil && ibge != "" {
					munsRDIbge6 = append(munsRDIbge6, ibge)
				}
			}
			rowsRD.Close()
		}
	} else {
		// Busca municípios pela coluna correspondente à regionalização selecionada
		queryCol := fmt.Sprintf(`
			SELECT ibge6_clean
			FROM v_demografia
			WHERE TRIM(CAST(%s AS VARCHAR)) = ?
		`, regDef.Column)
		rowsRD, err := DuckDB.Query(queryCol, nomeAgrupamento)

		if err == nil {
			for rowsRD.Next() {
				var ibge string
				if err := rowsRD.Scan(&ibge); err == nil && ibge != "" {
					munsRDIbge6 = append(munsRDIbge6, ibge)
				}
			}
			rowsRD.Close()
		}
	}

	// Fallback para Agreste Central se não encontrou municípios
	if len(munsRDIbge6) == 0 {
		log.Printf("[Regiões] Agrupamento '%s' não encontrado. Aplicando fallback 'Agreste Central'", nomeAgrupamento)
		nomeAgrupamento = "Agreste Central"
		isConsorcio = false
		rowsFallback, err := DuckDB.Query(`
			SELECT ibge6_clean
			FROM v_demografia
			WHERE regiao_de_desenvolvimento = 'Agreste Central'
		`)
		if err == nil {
			for rowsFallback.Next() {
				var ibge string
				if err := rowsFallback.Scan(&ibge); err == nil && ibge != "" {
					munsRDIbge6 = append(munsRDIbge6, ibge)
				}
			}
			rowsFallback.Close()
		}
	}

	// Montagem do GeoJSON local da Região / Consórcio a partir do índice em RAM
	var geoJSONRD interface{} = nil
	if fcRD := ConstruirGeoJSONPorIBGE6(munsRDIbge6); len(fcRD) > 0 {
		geoJSONRD = fcRD
	}

	// Demografia da RD / Consórcio em tabela limpa com CAPAG anexada
	var dfDemoRD []map[string]string
	if len(munsRDIbge6) > 0 {
		queryDemo := fmt.Sprintf(`
			SELECT d.* EXCLUDE (ibge6_clean),
			       COALESCE(c.indicador, 'n.d.') AS capag
			FROM v_demografia d
			LEFT JOIN (
				SELECT ibge6_clean, indicador 
				FROM v_indicadores 
				WHERE LOWER(nm_indicador) = 'capag' OR LOWER(sigla_indicador) = 'capag'
			) c ON d.ibge6_clean = c.ibge6_clean
			WHERE d.ibge6_clean IN (%s)
		`, makePlaceholders(len(munsRDIbge6)))
		dfDemoRD, _ = QueryToMaps(DuckDB, queryDemo, makeArgs(munsRDIbge6)...)
	}

	// 2. Indicadores Sociais da RD
	dfIndRD := make([]map[string]string, 0)
	if len(munsRDIbge6) > 0 {
		queryInd := fmt.Sprintf(`
			SELECT * EXCLUDE (ibge6_clean) FROM v_indicadores
			WHERE ibge6_clean IN (%s)
		`, makePlaceholders(len(munsRDIbge6)))
		dfIndRD, _ = QueryToMaps(DuckDB, queryInd, makeArgs(munsRDIbge6)...)
	}

	// 3. Iniciativas da RD
	dfIniRD := make([]map[string]string, 0)
	if len(munsRDIbge6) > 0 {
		queryIni := fmt.Sprintf(`
			SELECT * EXCLUDE (ibge6_clean) FROM v_iniciativas
			WHERE ibge6_clean IN (%s)
		`, makePlaceholders(len(munsRDIbge6)))
		dfIniRD, _ = QueryToMaps(DuckDB, queryIni, makeArgs(munsRDIbge6)...)
	}

	// 4. Emendas da RD
	dfEmeRD := make([]map[string]string, 0)
	if len(munsRDIbge6) > 0 {
		queryEme := fmt.Sprintf(`
			SELECT * EXCLUDE (ibge6_clean) FROM v_emendas
			WHERE ibge6_clean IN (%s)
		`, makePlaceholders(len(munsRDIbge6)))
		dfEmeRD, _ = QueryToMaps(DuckDB, queryEme, makeArgs(munsRDIbge6)...)
	}

	// 5. Dados Fiscais da RD
	dfFiscRD := make([]map[string]string, 0)
	if len(munsRDIbge6) > 0 {
		queryFisc := fmt.Sprintf(`
			SELECT f.* EXCLUDE (ibge6_clean), COALESCE(d.municipio, '') AS municipio
			FROM v_fiscais f
			LEFT JOIN (SELECT DISTINCT ibge6_clean, municipio FROM v_demografia) d ON f.ibge6_clean = d.ibge6_clean
			WHERE f.ibge6_clean IN (%s)
		`, makePlaceholders(len(munsRDIbge6)))
		dfFiscRD, _ = QueryToMaps(DuckDB, queryFisc, makeArgs(munsRDIbge6)...)
	}

	// 6. Chapéu de Palha (PCP) da RD
	dfPcpRD := make([]map[string]string, 0)
	if len(munsRDIbge6) > 0 {
		queryPcp := fmt.Sprintf(`
			SELECT * EXCLUDE (ibge6_clean) FROM v_pcp
			WHERE ibge6_clean IN (%s)
		`, makePlaceholders(len(munsRDIbge6)))
		dfPcpRD, _ = QueryToMaps(DuckDB, queryPcp, makeArgs(munsRDIbge6)...)
	}

	result := gin.H{
		"rd":             nomeAgrupamento,
		"tipo":           regDef.Key,
		"tipo_label":     regDef.Label,
		"is_consorcio":   isConsorcio,
		"consorcio":      nomeAgrupamento,
		"demografia_rd":  dfDemoRD,
		"indicadores_rd": dfIndRD,
		"iniciativas_rd": dfIniRD,
		"emendas_rd":     dfEmeRD,
		"fiscais_rd":     dfFiscRD,
		"pcp_rd":         dfPcpRD,
		"regic_rd":       DfRegicPE,
		"fluxos_pe":      DfFluxosPE,
		"geojson_rd":     geoJSONRD,
		"geojson_pe":     GeoJSONPE,
		"geojson_regic":  GeoJSONRegic,
	}

	cacheRegioesMutex.Lock()
	cacheRegioesData[cacheKey] = result
	cacheRegioesMutex.Unlock()

	c.JSON(http.StatusOK, result)
}

// =========================================================================
// ENDPOINTS ENXUTOS DE CARGA PROGRAMÁTICA (ON-DEMAND) PARA A ABA REGIÕES
// =========================================================================

type RegioesMapaIndicadorRequest struct {
	RD               string `json:"rd"`
	Tipo             string `json:"tipo"`
	Consorcio        string `json:"consorcio"`
	Valor            string `json:"valor"`
	Sigla            string `json:"sigla"`
	IncluirHistorico bool   `json:"incluir_historico"`
}

func makePlaceholdersReg(n int) string {
	if n <= 0 {
		return "''"
	}
	ph := make([]string, n)
	for i := 0; i < n; i++ {
		ph[i] = "?"
	}
	return strings.Join(ph, ", ")
}

func makeArgsReg(list []string) []interface{} {
	args := make([]interface{}, len(list))
	for i, v := range list {
		args[i] = v
	}
	return args
}

func resolverRecorteRegional(tipo, valor, rd, consorcio string) (RegionalizacaoDef, bool, string, []string) {
	regDef, found := buscarRegionalizacaoDef(tipo)
	if !found && strings.TrimSpace(tipo) != "" {
		regDef = RegionalizacoesDisponiveis[0]
	}

	isConsorcio := regDef.Key == "consorcio"
	nomeAgrupamento := strings.TrimSpace(valor)
	if nomeAgrupamento == "" && isConsorcio && strings.TrimSpace(consorcio) != "" {
		nomeAgrupamento = strings.TrimSpace(consorcio)
	}
	if nomeAgrupamento == "" {
		nomeAgrupamento = strings.TrimSpace(rd)
	}
	if nomeAgrupamento == "" {
		if isConsorcio {
			nomeAgrupamento = "CONIAPE – Consórcio Público Intermunicipal do Agreste Pernambucano e Fronteiras"
		} else {
			nomeAgrupamento = "Agreste Central"
		}
	}

	var munsRDIbge6 []string
	if isConsorcio {
		consorciosData := carregarConsorciosPE()
		var ibgesConsorcio []string
		for _, it := range consorciosData {
			if strings.EqualFold(it.Consorcio, nomeAgrupamento) ||
				(it.SiglaConsorcio != "" && strings.EqualFold(it.SiglaConsorcio, nomeAgrupamento)) ||
				strings.Contains(strings.ToLower(it.Consorcio), strings.ToLower(nomeAgrupamento)) {
				ibgeStr := fmt.Sprintf("%d", it.CodMunicipioIBGE)
				if len(ibgeStr) >= 6 {
					ibgesConsorcio = append(ibgesConsorcio, ibgeStr[:6])
				}
			}
		}
		if len(ibgesConsorcio) > 0 {
			q := fmt.Sprintf(`SELECT ibge6_clean FROM v_demografia WHERE ibge6_clean IN (%s)`, makePlaceholdersReg(len(ibgesConsorcio)))
			if rowsRD, err := DuckDB.Query(q, makeArgsReg(ibgesConsorcio)...); err == nil {
				for rowsRD.Next() {
					var ibge string
					if rowsRD.Scan(&ibge) == nil && ibge != "" {
						munsRDIbge6 = append(munsRDIbge6, ibge)
					}
				}
				rowsRD.Close()
			}
		}
	} else {
		q := fmt.Sprintf(`SELECT ibge6_clean FROM v_demografia WHERE TRIM(CAST(%s AS VARCHAR)) = ?`, regDef.Column)
		if rowsRD, err := DuckDB.Query(q, nomeAgrupamento); err == nil {
			for rowsRD.Next() {
				var ibge string
				if rowsRD.Scan(&ibge) == nil && ibge != "" {
					munsRDIbge6 = append(munsRDIbge6, ibge)
				}
			}
			rowsRD.Close()
		}
	}

	if len(munsRDIbge6) == 0 {
		nomeAgrupamento = "Agreste Central"
		isConsorcio = false
		if rowsFallback, err := DuckDB.Query(`SELECT ibge6_clean FROM v_demografia WHERE regiao_de_desenvolvimento = 'Agreste Central'`); err == nil {
			for rowsFallback.Next() {
				var ibge string
				if rowsFallback.Scan(&ibge) == nil && ibge != "" {
					munsRDIbge6 = append(munsRDIbge6, ibge)
				}
			}
			rowsFallback.Close()
		}
	}

	return regDef, isConsorcio, nomeAgrupamento, munsRDIbge6
}

// PostRegioesResumo retorna apenas o payload leve da 1ª dobra (KPIs, Resumo Executivo e demografia da RD), sem GeoJSON nem séries históricas.
func PostRegioesResumo(c *gin.Context) {
	var req RegioesDataRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		req.RD = "Agreste Central"
	}

	regDef, isConsorcio, nomeAgrupamento, munsRDIbge6 := resolverRecorteRegional(req.Tipo, req.Valor, req.RD, req.Consorcio)
	cacheKey := fmt.Sprintf("resumo:%s:%s", regDef.Key, nomeAgrupamento)

	cacheRegioesMutex.RLock()
	if cached, ok := cacheRegioesResumo[cacheKey]; ok {
		cacheRegioesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRegioesMutex.RUnlock()

	ph := makePlaceholdersReg(len(munsRDIbge6))
	args := makeArgsReg(munsRDIbge6)

	// 1. Demografia enxuta da RD com CAPAG
	dfDemoRD := make([]map[string]string, 0)
	if len(munsRDIbge6) > 0 {
		queryDemo := fmt.Sprintf(`
			SELECT d.* EXCLUDE (ibge6_clean),
			       COALESCE(c.indicador, 'n.d.') AS capag
			FROM v_demografia d
			LEFT JOIN (
				SELECT ibge6_clean, indicador
				FROM v_indicadores
				WHERE sigla_clean = 'capag' OR LOWER(nm_indicador) = 'capag'
			) c ON d.ibge6_clean = c.ibge6_clean
			WHERE d.ibge6_clean IN (%s)
		`, ph)
		dfDemoRD, _ = QueryToMaps(DuckDB, queryDemo, args...)
	}

	// 2. Apenas último ano dos indicadores usados nos KPIs e Resumo Executivo (6 dimensões)
	dfIndResumo := make([]map[string]string, 0)
	if len(munsRDIbge6) > 0 {
		queryInd := fmt.Sprintf(`
			WITH ult AS (
				SELECT ibge6, nm_municipio, sigla_indicador, nm_indicador, ano, indicador,
				       ROW_NUMBER() OVER (PARTITION BY ibge6_clean, sigla_clean ORDER BY ano_clean DESC) AS rn
				FROM v_indicadores
				WHERE ibge6_clean IN (%s)
				  AND sigla_clean IN (
					'pib_1000','pibpc','vab_agro','vab_ind','vab_serv','vab_adm',
					'perc_pop_urb','perc_pop_rur','rd_pop','ind_envelhecimento',
					'cob_fibra','ibc_anatel','pct_estab_alta_tec','pct_estab_infocom',
					'ivcad','tx_cad_pessoas','cad_pessoas','ideb_5ano','ideb_9ano',
					'pct_agua_rede','pct_esgoto_rede','mvi','capag',
					'emp_agro','emp_ind','emp_serv','estab_agro','estab_ind','estab_serv'
				  )
			)
			SELECT ibge6, nm_municipio, sigla_indicador, nm_indicador, ano, indicador
			FROM ult
			WHERE rn = 1
		`, ph)
		dfIndResumo, _ = QueryToMaps(DuckDB, queryInd, args...)
	}

	// 3. Totais agregados de Iniciativas (em vez de enviar centenas de linhas)
	var qtdIniciativas int
	var valorIniciativas float64
	if len(munsRDIbge6) > 0 {
		qIni := fmt.Sprintf(`
			SELECT COUNT(*), COALESCE(SUM(TRY_CAST(REPLACE(CAST(valor_total AS VARCHAR), ',', '.') AS DOUBLE)), 0)
			FROM v_iniciativas
			WHERE ibge6_clean IN (%s)
		`, ph)
		_ = DuckDB.QueryRow(qIni, args...).Scan(&qtdIniciativas, &valorIniciativas)
	}

	// 4. Dados Fiscais: apenas o último exercício disponível por município
	dfFiscResumo := make([]map[string]string, 0)
	if len(munsRDIbge6) > 0 {
		qFisc := fmt.Sprintf(`
			WITH max_ex AS (
				SELECT ibge6_clean, MAX(TRY_CAST(exercicio AS INTEGER)) AS max_ano
				FROM v_fiscais
				WHERE ibge6_clean IN (%s)
				GROUP BY ibge6_clean
			)
			SELECT f.ibge6, f.exercicio, f.mes_referencia, f.periodo, f.indicador, f.valor, COALESCE(d.municipio, '') AS municipio
			FROM v_fiscais f
			INNER JOIN max_ex m ON f.ibge6_clean = m.ibge6_clean AND TRY_CAST(f.exercicio AS INTEGER) = m.max_ano
			LEFT JOIN (SELECT DISTINCT ibge6_clean, municipio FROM v_demografia) d ON f.ibge6_clean = d.ibge6_clean
		`, ph)
		dfFiscResumo, _ = QueryToMaps(DuckDB, qFisc, args...)
	}

	// 5. REGIC filtrado apenas para os municípios da RD (em vez de 185 linhas)
	ibgeSet := make(map[string]bool, len(munsRDIbge6))
	for _, cod := range munsRDIbge6 {
		ibgeSet[cod] = true
	}
	regicResumo := make([]map[string]string, 0, len(munsRDIbge6))
	for _, r := range DfRegicPE {
		cod := r["ibge6_clean"]
		if len(cod) >= 6 && ibgeSet[cod[:6]] {
			regicResumo = append(regicResumo, r)
		}
	}

	result := gin.H{
		"rd":                   nomeAgrupamento,
		"tipo":                 regDef.Key,
		"tipo_label":           regDef.Label,
		"is_consorcio":         isConsorcio,
		"consorcio":            nomeAgrupamento,
		"ibges_rd":             munsRDIbge6,
		"demografia_rd":        dfDemoRD,
		"indicadores_rd":       dfIndResumo,
		"fiscais_rd":           dfFiscResumo,
		"regic_rd":             regicResumo,
		"iniciativas_resumo": gin.H{
			"qtd":         qtdIniciativas,
			"valor_total": valorIniciativas,
		},
		"modo_enxuto": true,
	}

	cacheRegioesMutex.Lock()
	cacheRegioesResumo[cacheKey] = result
	cacheRegioesMutex.Unlock()

	c.JSON(http.StatusOK, result)
}

// GetRegioesRegicBase retorna o GeoJSON estadual (185 municípios) e a tabela REGIC completa (cacheável 1x por sessão).
func GetRegioesRegicBase(c *gin.Context) {
	c.Header("Cache-Control", "public, max-age=3600")
	c.JSON(http.StatusOK, gin.H{
		"geojson_pe": GeoJSONPE,
		"regic_rd":   DfRegicPE,
	})
}

// GetRegioesRegicFluxos retorna fluxos REGIC e o GeoJSON expandido da rede (carregado apenas se o usuário ativar rotas).
func GetRegioesRegicFluxos(c *gin.Context) {
	c.Header("Cache-Control", "public, max-age=3600")
	c.JSON(http.StatusOK, gin.H{
		"fluxos_pe":     DfFluxosPE,
		"geojson_regic": GeoJSONRegic,
	})
}

// PostRegioesMapaIndicador retorna os valores apenas do indicador solicitado para o Mapa 2 (com série histórica opcional).
func PostRegioesMapaIndicador(c *gin.Context) {
	var req RegioesMapaIndicadorRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Payload inválido"})
		return
	}

	sigla := strings.ToLower(strings.TrimSpace(req.Sigla))
	if sigla == "" {
		sigla = "pop_2026"
	}

	regDef, _, nomeAgrupamento, munsRDIbge6 := resolverRecorteRegional(req.Tipo, req.Valor, req.RD, req.Consorcio)
	cacheKey := fmt.Sprintf("mapaind:%s:%s:%s:%t", regDef.Key, nomeAgrupamento, sigla, req.IncluirHistorico)

	cacheRegioesMutex.RLock()
	if cached, ok := cacheRegioesMapaInd[cacheKey]; ok {
		cacheRegioesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRegioesMutex.RUnlock()

	ph := makePlaceholdersReg(len(munsRDIbge6))
	args := makeArgsReg(munsRDIbge6)

	res := gin.H{
		"rd":                nomeAgrupamento,
		"sigla":             sigla,
		"incluir_historico": req.IncluirHistorico,
		"indicadores_rd":    make([]map[string]string, 0),
		"fiscais_rd":        make([]map[string]string, 0),
	}

	if strings.HasPrefix(sigla, "fisc_") && len(munsRDIbge6) > 0 {
		var qFisc string
		if req.IncluirHistorico {
			qFisc = fmt.Sprintf(`
				SELECT f.ibge6, f.exercicio, f.mes_referencia, f.periodo, f.indicador, f.valor, COALESCE(d.municipio, '') AS municipio
				FROM v_fiscais f
				LEFT JOIN (SELECT DISTINCT ibge6_clean, municipio FROM v_demografia) d ON f.ibge6_clean = d.ibge6_clean
				WHERE f.ibge6_clean IN (%s)
			`, ph)
		} else {
			qFisc = fmt.Sprintf(`
				WITH max_ex AS (
					SELECT ibge6_clean, MAX(TRY_CAST(exercicio AS INTEGER)) AS max_ano
					FROM v_fiscais
					WHERE ibge6_clean IN (%s)
					GROUP BY ibge6_clean
				)
				SELECT f.ibge6, f.exercicio, f.mes_referencia, f.periodo, f.indicador, f.valor, COALESCE(d.municipio, '') AS municipio
				FROM v_fiscais f
				INNER JOIN max_ex m ON f.ibge6_clean = m.ibge6_clean AND TRY_CAST(f.exercicio AS INTEGER) = m.max_ano
				LEFT JOIN (SELECT DISTINCT ibge6_clean, municipio FROM v_demografia) d ON f.ibge6_clean = d.ibge6_clean
			`, ph)
		}
		if rows, err := QueryToMaps(DuckDB, qFisc, args...); err == nil {
			res["fiscais_rd"] = rows
		}
	} else if sigla != "pop_2026" && sigla != "capag" && len(munsRDIbge6) > 0 {
		argsWithSigla := append(append([]interface{}{}, args...), sigla)
		var qInd string
		if req.IncluirHistorico {
			qInd = fmt.Sprintf(`
				SELECT ibge6, nm_municipio, sigla_indicador, nm_indicador, ano, indicador
				FROM v_indicadores
				WHERE ibge6_clean IN (%s) AND sigla_clean = ?
			`, ph)
		} else {
			qInd = fmt.Sprintf(`
				WITH ult AS (
					SELECT ibge6, nm_municipio, sigla_indicador, nm_indicador, ano, indicador,
					       ROW_NUMBER() OVER (PARTITION BY ibge6_clean ORDER BY ano_clean DESC) AS rn
					FROM v_indicadores
					WHERE ibge6_clean IN (%s) AND sigla_clean = ?
				)
				SELECT ibge6, nm_municipio, sigla_indicador, nm_indicador, ano, indicador
				FROM ult
				WHERE rn = 1
			`, ph)
		}
		if rows, err := QueryToMaps(DuckDB, qInd, argsWithSigla...); err == nil {
			res["indicadores_rd"] = rows
		}
	}

	cacheRegioesMutex.Lock()
	cacheRegioesMapaInd[cacheKey] = res
	cacheRegioesMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// PostRegioesMatriz retorna apenas o último ano dos indicadores necessários para a Matriz Diagnóstica dos Municípios.
func PostRegioesMatriz(c *gin.Context) {
	var req RegioesDataRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		req.RD = "Agreste Central"
	}

	regDef, _, nomeAgrupamento, munsRDIbge6 := resolverRecorteRegional(req.Tipo, req.Valor, req.RD, req.Consorcio)
	cacheKey := fmt.Sprintf("matriz:%s:%s", regDef.Key, nomeAgrupamento)

	cacheRegioesMutex.RLock()
	if cached, ok := cacheRegioesMatriz[cacheKey]; ok {
		cacheRegioesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRegioesMutex.RUnlock()

	ph := makePlaceholdersReg(len(munsRDIbge6))
	args := makeArgsReg(munsRDIbge6)

	dfIndMatriz := make([]map[string]string, 0)
	if len(munsRDIbge6) > 0 {
		qMat := fmt.Sprintf(`
			WITH ult AS (
				SELECT ibge6, nm_municipio, sigla_indicador, nm_indicador, ano, indicador,
				       ROW_NUMBER() OVER (PARTITION BY ibge6_clean, sigla_clean ORDER BY ano_clean DESC) AS rn
				FROM v_indicadores
				WHERE ibge6_clean IN (%s)
			)
			SELECT ibge6, nm_municipio, sigla_indicador, nm_indicador, ano, indicador
			FROM ult
			WHERE rn = 1
		`, ph)
		dfIndMatriz, _ = QueryToMaps(DuckDB, qMat, args...)
	}

	res := gin.H{
		"rd":             nomeAgrupamento,
		"indicadores_rd": dfIndMatriz,
	}

	cacheRegioesMutex.Lock()
	cacheRegioesMatriz[cacheKey] = res
	cacheRegioesMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// GetRegioesMapaRegionalizacao retorna o mapeamento ibge6 -> categoria para qualquer regionalização suportada.
func GetRegioesMapaRegionalizacao(c *gin.Context) {
	tipo := strings.ToLower(strings.TrimSpace(c.DefaultQuery("tipo", "rd")))
	regDef, found := buscarRegionalizacaoDef(tipo)
	if !found {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Tipo de regionalização inválido"})
		return
	}

	cacheRegioesMutex.RLock()
	if cached, ok := cacheRegioesMapaReg[regDef.Key]; ok {
		cacheRegioesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRegioesMutex.RUnlock()

	municipios := make(map[string]string)
	catSet := make(map[string]bool)

	if regDef.Key == "consorcio" {
		for _, it := range carregarConsorciosPE() {
			ib := fmt.Sprintf("%d", it.CodMunicipioIBGE)
			if len(ib) >= 6 {
				ib = ib[:6]
			}
			nome := strings.TrimSpace(it.Consorcio)
			if ib != "" && nome != "" {
				if _, exists := municipios[ib]; !exists {
					municipios[ib] = nome
				}
				catSet[nome] = true
			}
		}
	} else {
		tableName := "v_demografia"
		if regDef.Key == "rede_imediata" || regDef.Key == "rede_regional" {
			if !redesTablesReady {
				c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de redes não carregadas"})
				return
			}
			tableName = "v_redes_particao"
		}
		q := fmt.Sprintf(
			"SELECT ibge6_clean, CAST(%s AS VARCHAR) AS val FROM %s WHERE ibge6_clean IS NOT NULL AND %s IS NOT NULL AND TRIM(CAST(%s AS VARCHAR)) != ''",
			regDef.Column, tableName, regDef.Column, regDef.Column,
		)
		rows, err := DuckDB.Query(q)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var ib, val string
				if err := rows.Scan(&ib, &val); err == nil {
					ib = strings.TrimSpace(ib)
					val = strings.TrimSpace(val)
					if len(ib) >= 6 {
						ib = ib[:6]
					}
					if ib != "" && val != "" {
						municipios[ib] = val
						catSet[val] = true
					}
				}
			}
		}
	}

	var categorias []string
	for k := range catSet {
		categorias = append(categorias, k)
	}
	// Ordenação alfabética simples
	for i := 0; i < len(categorias); i++ {
		for j := i + 1; j < len(categorias); j++ {
			if strings.ToLower(categorias[j]) < strings.ToLower(categorias[i]) {
				categorias[i], categorias[j] = categorias[j], categorias[i]
			}
		}
	}

	res := gin.H{
		"tipo":       regDef.Key,
		"label":      regDef.Label,
		"categorias": categorias,
		"municipios": municipios,
	}

	cacheRegioesMutex.Lock()
	cacheRegioesMapaReg[regDef.Key] = res
	cacheRegioesMutex.Unlock()

	c.JSON(http.StatusOK, res)
}
