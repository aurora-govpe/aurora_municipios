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
	cacheRegioesMutex sync.RWMutex
	cacheRegioesData  = make(map[string]gin.H)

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
	"Araripe",
	"Itaparica",
	"Mata Norte",
	"Mata Sul",
	"Metropolitana",
	"Pajeú",
	"Sertão Central",
	"Sertão do Moxotó",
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
		q := fmt.Sprintf(
			"SELECT DISTINCT CAST(%s AS VARCHAR) AS val FROM v_demografia WHERE %s IS NOT NULL AND TRIM(CAST(%s AS VARCHAR)) != '' ORDER BY val ASC",
			regDef.Column, regDef.Column, regDef.Column,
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
