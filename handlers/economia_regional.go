package handlers

import (
	"database/sql"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

var (
	cacheEcoMutex   sync.RWMutex
	cacheEcoFiltros gin.H
	cacheEcoData    = make(map[string]gin.H)
	ecoTablesReady  bool
)

// ResetEconomiaRegionalCache limpa o cache em memória do módulo Economia Regional.
func ResetEconomiaRegionalCache() {
	cacheEcoMutex.Lock()
	defer cacheEcoMutex.Unlock()
	cacheEcoFiltros = nil
	cacheEcoData = make(map[string]gin.H)
}

func resolveEcoParquetPath(filename string) (string, bool) {
	if dir := strings.TrimSpace(os.Getenv("AURORA_PARQUET_DIR")); dir != "" {
		cand := filepath.Join(dir, filename)
		if _, err := os.Stat(cand); err == nil {
			return filepath.ToSlash(cand), true
		}
	}
	for _, base := range []string{"data/parquet", "../data/parquet"} {
		cand := filepath.Join(base, filename)
		if _, err := os.Stat(cand); err == nil {
			return filepath.ToSlash(cand), true
		}
	}
	return filepath.ToSlash(filepath.Join("data/parquet", filename)), false
}

// InitEconomiaRegionalData carrega os 4 Parquets pré-computados de Economia Regional (RD) no DuckDB em RAM.
func InitEconomiaRegionalData(db *sql.DB) {
	if db == nil {
		return
	}
	ResetEconomiaRegionalCache()

	specs := []struct {
		table   string
		file    string
		indexes []string
	}{
		{
			table: "v_eco_base_rd_setor",
			file:  "df_base_rd_setor.parquet",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_eco_base_rd_ano ON v_eco_base_rd_setor (rd, ano, variavel)",
			},
		},
		{
			table: "v_eco_ql_rd",
			file:  "df_ql_rd.parquet",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_eco_ql_rd_ref_ano ON v_eco_ql_rd (rd, referencia, ano)",
				"CREATE INDEX IF NOT EXISTS idx_eco_ql_setor ON v_eco_ql_rd (setor, referencia, ano)",
			},
		},
		{
			table: "v_eco_hhi_rd",
			file:  "df_hhi_rd.parquet",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_eco_hhi_rd_ano ON v_eco_hhi_rd (rd, ano)",
			},
		},
		{
			table: "v_eco_shift_share_rd",
			file:  "df_shift_share_rd.parquet",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_eco_ss_rd_jan ON v_eco_shift_share_rd (rd, janela, ano_fim, referencia)",
				"CREATE INDEX IF NOT EXISTS idx_eco_ss_setor ON v_eco_shift_share_rd (setor, janela, ano_fim, referencia)",
			},
		},
		{
			table: "v_eco_complementares_rd",
			file:  "df_indicadores_complementares_rd.parquet",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_eco_comp_rd_ano ON v_eco_complementares_rd (rd, ano)",
			},
		},
	}

	okCount := 0
	for _, sp := range specs {
		path, ok := resolveEcoParquetPath(sp.file)
		if !ok {
			log.Printf("⚠️ [Economia Regional] Parquet não encontrado: %s", path)
			continue
		}
		q := fmt.Sprintf("CREATE OR REPLACE TABLE %s AS SELECT * FROM read_parquet('%s')", sp.table, path)
		if _, err := db.Exec(q); err != nil {
			log.Printf("⚠️ [Economia Regional] Erro ao carregar %s: %v", sp.table, err)
			continue
		}
		for _, idx := range sp.indexes {
			_, _ = db.Exec(idx)
		}
		log.Printf("✅ Tabela %s carregada com sucesso.", sp.table)
		okCount++
	}

	ecoTablesReady = (okCount == len(specs))
}

func notasMetodologicasEconomiaRegional() gin.H {
	return gin.H{
		"fonte":       "RAIS/MTE (Base dos Dados) — vínculos ativos em 31/12 (cobre apenas o mercado de trabalho formal; não inclui informalidade).",
		"esocial":     "Atenção à transição para o eSocial (2019–2022) ao interpretar variações abruptas em janelas que cruzem esse período.",
		"deflator":    "Valores de massa salarial real deflacionados pelo IPCA (base 2026).",
		"granularidade": "Indicadores pré-computados por Região de Desenvolvimento (RD) e CNAE 2.0 Divisão (2 dígitos).",
	}
}

func normalizarReferenciaEco(ref string) string {
	r := strings.ToUpper(strings.TrimSpace(ref))
	if r == "BR" {
		return "BR"
	}
	return "PE"
}

func normalizarJanelaEco(j string) string {
	switch strings.ToLower(strings.TrimSpace(j)) {
	case "2a", "3a", "4a", "5a":
		return strings.ToLower(strings.TrimSpace(j))
	default:
		return "5a"
	}
}

func parseIntDefault(raw string, def int) int {
	v, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil {
		return def
	}
	return v
}

func parseBoolDefault(raw string, def bool) bool {
	s := strings.ToLower(strings.TrimSpace(raw))
	if s == "" {
		return def
	}
	return s == "true" || s == "1" || s == "sim" || s == "on"
}

// GetEconomiaRegionalFiltros retorna metadados de filtro (RDs, anos, referências, janelas e 87 setores CNAE).
func GetEconomiaRegionalFiltros(c *gin.Context) {
	if !ecoTablesReady || DuckDB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Economia Regional não disponíveis"})
		return
	}

	cacheEcoMutex.RLock()
	if cacheEcoFiltros != nil {
		cached := cacheEcoFiltros
		cacheEcoMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheEcoMutex.RUnlock()

	// 1. RDs ordenadas por cod_rd
	rds := make([]gin.H, 0, 12)
	if rows, err := DuckDB.Query(`SELECT DISTINCT cod_rd, rd FROM v_eco_hhi_rd ORDER BY cod_rd ASC`); err == nil {
		for rows.Next() {
			var cod, nome string
			if rows.Scan(&cod, &nome) == nil {
				rds = append(rds, gin.H{"cod_rd": cod, "rd": nome})
			}
		}
		rows.Close()
	}

	// 2. Anos disponíveis
	anos := make([]int, 0, 11)
	if rows, err := DuckDB.Query(`SELECT DISTINCT ano FROM v_eco_hhi_rd ORDER BY ano DESC`); err == nil {
		for rows.Next() {
			var a int
			if rows.Scan(&a) == nil {
				anos = append(anos, a)
			}
		}
		rows.Close()
	}

	// 3. Janelas Shift-Share e pares (ano_ini, ano_fim)
	janelaAnos := make(map[string][]gin.H)
	if rows, err := DuckDB.Query(`SELECT DISTINCT janela, ano_ini, ano_fim FROM v_eco_shift_share_rd ORDER BY janela ASC, ano_fim DESC`); err == nil {
		for rows.Next() {
			var j string
			var ini, fim int
			if rows.Scan(&j, &ini, &fim) == nil {
				janelaAnos[j] = append(janelaAnos[j], gin.H{
					"ano_ini": ini,
					"ano_fim": fim,
					"label":   fmt.Sprintf("%d–%d", ini, fim),
				})
			}
		}
		rows.Close()
	}
	janelasOrder := []string{"2a", "3a", "4a", "5a"}
	janelas := make([]gin.H, 0, 4)
	for _, jk := range janelasOrder {
		if lista, ok := janelaAnos[jk]; ok {
			janelas = append(janelas, gin.H{
				"key":      jk,
				"label":    strings.Replace(jk, "a", " anos", 1),
				"periodos": lista,
			})
		}
	}

	// 4. Setores CNAE 2.0 (2 dígitos)
	setores := make([]gin.H, 0, 90)
	if rows, err := DuckDB.Query(`SELECT DISTINCT setor, nm_setor FROM v_eco_base_rd_setor ORDER BY setor ASC`); err == nil {
		for rows.Next() {
			var cod, nm string
			if rows.Scan(&cod, &nm) == nil {
				setores = append(setores, gin.H{"setor": cod, "nm_setor": nm})
			}
		}
		rows.Close()
	}

	ultimoAno := 2025
	if len(anos) > 0 {
		ultimoAno = anos[0]
	}

	res := gin.H{
		"rds":         rds,
		"anos":        anos,
		"referencias": []string{"PE", "BR"},
		"janelas":     janelas,
		"setores":     setores,
		"defaults": gin.H{
			"ano":           ultimoAno,
			"referencia":    "PE",
			"janela":        "5a",
			"ano_fim":       ultimoAno,
			"massa_critica": true,
		},
		"notas_metodologicas": notasMetodologicasEconomiaRegional(),
	}

	cacheEcoMutex.Lock()
	cacheEcoFiltros = res
	cacheEcoMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// GetEconomiaRegionalRD retorna o pacote analítico completo (QL, HHI, Shift-Share e Base Setorial) para uma RD.
func GetEconomiaRegionalRD(c *gin.Context) {
	if !ecoTablesReady || DuckDB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Economia Regional não disponíveis"})
		return
	}

	rd := strings.TrimSpace(c.Query("rd"))
	if rd == "" {
		rd = "Agreste Central"
	}
	ano := parseIntDefault(c.Query("ano"), 2025)
	ref := normalizarReferenciaEco(c.Query("referencia"))
	janela := normalizarJanelaEco(c.Query("janela"))
	anoFim := parseIntDefault(c.Query("ano_fim"), 2025)
	massaCritica := parseBoolDefault(c.Query("massa_critica"), true)

	cacheKey := fmt.Sprintf("rd:%s|%d|%s|%s|%d|%t", rd, ano, ref, janela, anoFim, massaCritica)
	cacheEcoMutex.RLock()
	if cached, ok := cacheEcoData[cacheKey]; ok {
		cacheEcoMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheEcoMutex.RUnlock()

	// 1. Base setorial agregada (vínculos e massas salariais no ano selecionado)
	var vinculosAtivos, massaSalarial, massaSalarialReal float64
	if rows, err := DuckDB.Query(`
		SELECT variavel, SUM(valor) AS total
		FROM v_eco_base_rd_setor
		WHERE rd = ? AND ano = ?
		GROUP BY variavel
	`, rd, ano); err == nil {
		for rows.Next() {
			var vr string
			var tot float64
			if rows.Scan(&vr, &tot) == nil {
				switch vr {
				case "vinculos_ativos":
					vinculosAtivos = tot
				case "massa_salarial":
					massaSalarial = tot
				case "massa_salarial_real":
					massaSalarialReal = tot
				}
			}
		}
		rows.Close()
	}

	// 2. HHI comparativo entre as 12 RDs no ano selecionado
	hhiComp := make([]gin.H, 0, 12)
	var codRD string
	var nSetores int
	var hhiVal, hhiNorm float64
	rankHHI := 0
	if rows, err := DuckDB.Query(`
		SELECT rd, cod_rd, n_setores, hhi, hhi_norm
		FROM v_eco_hhi_rd
		WHERE ano = ?
		ORDER BY hhi_norm DESC
	`, ano); err == nil {
		idx := 0
		for rows.Next() {
			var rName, cRD string
			var ns int
			var h, hn float64
			if rows.Scan(&rName, &cRD, &ns, &h, &hn) == nil {
				idx++
				ativa := strings.EqualFold(rName, rd)
				if ativa {
					codRD = cRD
					nSetores = ns
					hhiVal = h
					hhiNorm = hn
					rankHHI = idx
				}
				hhiComp = append(hhiComp, gin.H{
					"rd":        rName,
					"cod_rd":    cRD,
					"n_setores": ns,
					"hhi":       h,
					"hhi_norm":  hn,
					"rank":      idx,
					"ativa":     ativa,
				})
			}
		}
		rows.Close()
	}

	// 3. Série histórica HHI (2015–2025) da RD selecionada
	hhiSerie := make([]gin.H, 0, 11)
	if rows, err := DuckDB.Query(`
		SELECT ano, n_setores, hhi, hhi_norm
		FROM v_eco_hhi_rd
		WHERE rd = ?
		ORDER BY ano ASC
	`, rd); err == nil {
		for rows.Next() {
			var a, ns int
			var h, hn float64
			if rows.Scan(&a, &ns, &h, &hn) == nil {
				hhiSerie = append(hhiSerie, gin.H{
					"ano":       a,
					"n_setores": ns,
					"hhi":       h,
					"hhi_norm":  hn,
				})
			}
		}
		rows.Close()
	}

	// 4. Quociente Locacional (QL) da RD no ano e referência selecionados
	qlRows := make([]gin.H, 0, 87)
	setoresEsp := 0
	setoresEspMC := 0
	totalSetoresQL := 0
	if rows, err := DuckDB.Query(`
		SELECT setor, nm_setor, valor, part_rd, part_ref, ql, flag_massa_critica
		FROM v_eco_ql_rd
		WHERE rd = ? AND ano = ? AND referencia = ?
		ORDER BY ql DESC
	`, rd, ano, ref); err == nil {
		for rows.Next() {
			var setor, nm string
			var valor, partRD, partRef, ql float64
			var mc bool
			if rows.Scan(&setor, &nm, &valor, &partRD, &partRef, &ql, &mc) == nil {
				totalSetoresQL++
				if ql > 1.0 && mc {
					setoresEspMC++
				}
				if massaCritica && !mc {
					continue
				}
				if ql > 1.0 {
					setoresEsp++
				}
				qlRows = append(qlRows, gin.H{
					"setor":              setor,
					"nm_setor":           nm,
					"valor":              valor,
					"part_rd":            partRD,
					"part_ref":           partRef,
					"ql":                 ql,
					"flag_massa_critica": mc,
				})
			}
		}
		rows.Close()
	}

	// 5. Shift-Share da RD na janela, ano_fim e referência selecionados
	ssRows := make([]gin.H, 0, 87)
	var anoIni int
	var totValIni, totValFim, totDelta, totEfEst, totEfEstr, totEfComp float64
	var nNovos, nExtintos int
	if rows, err := DuckDB.Query(`
		SELECT ano_ini, setor, nm_setor, val_ini, val_fim, delta_total,
		       ef_estadual, ef_estrutural, ef_competitivo,
		       flag_novo_setor, flag_setor_extinto
		FROM v_eco_shift_share_rd
		WHERE rd = ? AND janela = ? AND ano_fim = ? AND referencia = ?
		ORDER BY delta_total DESC
	`, rd, janela, anoFim, ref); err == nil {
		for rows.Next() {
			var aIni int
			var setor, nm string
			var vIni, vFim, dTot, eEst, eEstr, eComp float64
			var fNovo, fExt bool
			if rows.Scan(&aIni, &setor, &nm, &vIni, &vFim, &dTot, &eEst, &eEstr, &eComp, &fNovo, &fExt) == nil {
				anoIni = aIni
				totValIni += vIni
				totValFim += vFim
				totDelta += dTot
				totEfEst += eEst
				totEfEstr += eEstr
				totEfComp += eComp
				if fNovo {
					nNovos++
				}
				if fExt {
					nExtintos++
				}
				ssRows = append(ssRows, gin.H{
					"setor":              setor,
					"nm_setor":           nm,
					"val_ini":            vIni,
					"val_fim":            vFim,
					"delta_total":        dTot,
					"ef_estadual":        eEst,
					"ef_estrutural":      eEstr,
					"ef_competitivo":     eComp,
					"flag_novo_setor":    fNovo,
					"flag_setor_extinto": fExt,
				})
			}
		}
		rows.Close()
	}

	alertaEsocial := (anoIni > 0 && anoIni <= 2022 && anoFim >= 2019) || (ano >= 2019 && ano <= 2022)

	res := gin.H{
		"rd":             rd,
		"cod_rd":         codRD,
		"ano":            ano,
		"referencia":     ref,
		"janela":         janela,
		"ano_ini":        anoIni,
		"ano_fim":        anoFim,
		"massa_critica":  massaCritica,
		"alerta_esocial": alertaEsocial,
		"kpis": gin.H{
			"vinculos_ativos":           vinculosAtivos,
			"massa_salarial":            massaSalarial,
			"massa_salarial_real":       massaSalarialReal,
			"n_setores":                 nSetores,
			"hhi":                       hhiVal,
			"hhi_norm":                  hhiNorm,
			"rank_hhi_pe":               rankHHI,
			"total_rds":                 len(hhiComp),
			"setores_especializados":    setoresEsp,
			"setores_especializados_mc": setoresEspMC,
			"total_setores_ql":          totalSetoresQL,
		},
		"ql":              qlRows,
		"hhi_comparativo": hhiComp,
		"hhi_serie":       hhiSerie,
		"shift_share":     ssRows,
		"shift_share_totais": gin.H{
			"val_ini":        totValIni,
			"val_fim":        totValFim,
			"delta_total":    totDelta,
			"ef_estadual":    totEfEst,
			"ef_estrutural":  totEfEstr,
			"ef_competitivo": totEfComp,
			"n_novos":        nNovos,
			"n_extintos":     nExtintos,
		},
		"orientacoes":         montarOrientacoesDiagnosticoRD(DuckDB, rd, ano, ref, janela, anoIni, anoFim, massaCritica, vinculosAtivos, massaSalarialReal, nSetores, hhiNorm, rankHHI, qlRows, hhiSerie, ssRows, totValIni, totValFim, totDelta, totEfEst, totEfEstr, totEfComp, nNovos, nExtintos),
		"notas_metodologicas": notasMetodologicasEconomiaRegional(),
	}

	cacheEcoMutex.Lock()
	cacheEcoData[cacheKey] = res
	cacheEcoMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// GetEconomiaRegionalResumoRD retorna resumo ultraleve da RD para o card contextual na tela de Municípios.
func GetEconomiaRegionalResumoRD(c *gin.Context) {
	if !ecoTablesReady || DuckDB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Economia Regional não disponíveis"})
		return
	}

	rd := strings.TrimSpace(c.Query("rd"))
	if rd == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Parâmetro rd é obrigatório"})
		return
	}

	cacheKey := "resumo-rd:" + rd
	cacheEcoMutex.RLock()
	if cached, ok := cacheEcoData[cacheKey]; ok {
		cacheEcoMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheEcoMutex.RUnlock()

	ano := 2025
	var vinculosAtivos, massaReal float64
	if rows, err := DuckDB.Query(`
		SELECT variavel, SUM(valor)
		FROM v_eco_base_rd_setor
		WHERE rd = ? AND ano = ? AND variavel IN ('vinculos_ativos', 'massa_salarial_real')
		GROUP BY variavel
	`, rd, ano); err == nil {
		for rows.Next() {
			var vr string
			var tot float64
			if rows.Scan(&vr, &tot) == nil {
				if vr == "vinculos_ativos" {
					vinculosAtivos = tot
				} else if vr == "massa_salarial_real" {
					massaReal = tot
				}
			}
		}
		rows.Close()
	}

	var nSetores, rankHHI, totalRDs int
	var hhiNorm float64
	if rows, err := DuckDB.Query(`
		SELECT rd, n_setores, hhi_norm
		FROM v_eco_hhi_rd
		WHERE ano = ?
		ORDER BY hhi_norm DESC
	`, ano); err == nil {
		idx := 0
		for rows.Next() {
			var rName string
			var ns int
			var hn float64
			if rows.Scan(&rName, &ns, &hn) == nil {
				idx++
				if strings.EqualFold(rName, rd) {
					nSetores = ns
					hhiNorm = hn
					rankHHI = idx
				}
			}
		}
		totalRDs = idx
		rows.Close()
	}

	topQL := make([]gin.H, 0, 3)
	var setoresEspMC int
	if rows, err := DuckDB.Query(`
		SELECT setor, nm_setor, valor, ql, part_rd
		FROM v_eco_ql_rd
		WHERE rd = ? AND ano = ? AND referencia = 'PE' AND flag_massa_critica = TRUE AND ql > 1.0
		ORDER BY ql DESC
	`, rd, ano); err == nil {
		for rows.Next() {
			var setor, nm string
			var valor, ql, partRD float64
			if rows.Scan(&setor, &nm, &valor, &ql, &partRD) == nil {
				setoresEspMC++
				if len(topQL) < 3 {
					topQL = append(topQL, gin.H{
						"setor":    setor,
						"nm_setor": nm,
						"valor":    valor,
						"ql":       ql,
						"part_rd":  partRD,
					})
				}
			}
		}
		rows.Close()
	}

	var ssIni int
	var ssDelta, ssEst, ssEstr, ssComp float64
	_ = DuckDB.QueryRow(`
		SELECT COALESCE(MIN(ano_ini), 2020),
		       COALESCE(SUM(delta_total), 0),
		       COALESCE(SUM(ef_estadual), 0),
		       COALESCE(SUM(ef_estrutural), 0),
		       COALESCE(SUM(ef_competitivo), 0)
		FROM v_eco_shift_share_rd
		WHERE rd = ? AND janela = '5a' AND ano_fim = 2025 AND referencia = 'PE'
	`, rd).Scan(&ssIni, &ssDelta, &ssEst, &ssEstr, &ssComp)

	res := gin.H{
		"rd":                        rd,
		"ano":                       ano,
		"vinculos_ativos":           vinculosAtivos,
		"massa_salarial_real":       massaReal,
		"n_setores":                 nSetores,
		"hhi_norm":                  hhiNorm,
		"rank_hhi_pe":               rankHHI,
		"total_rds":                 totalRDs,
		"setores_especializados_mc": setoresEspMC,
		"top_ql":                    topQL,
		"shift_share_5a": gin.H{
			"janela":         "5a",
			"ano_ini":        ssIni,
			"ano_fim":        2025,
			"delta_total":    ssDelta,
			"ef_estadual":    ssEst,
			"ef_estrutural":  ssEstr,
			"ef_competitivo": ssComp,
		},
		"notas_metodologicas": notasMetodologicasEconomiaRegional(),
	}

	cacheEcoMutex.Lock()
	cacheEcoData[cacheKey] = res
	cacheEcoMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// GetEconomiaRegionalMapa retorna os valores das 12 RDs para visualização coroplética na aba Mapas.
func GetEconomiaRegionalMapa(c *gin.Context) {
	if !ecoTablesReady || DuckDB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Economia Regional não disponíveis"})
		return
	}

	metrica := strings.ToLower(strings.TrimSpace(c.Query("metrica")))
	if metrica == "" {
		metrica = "hhi_norm"
	}
	ano := parseIntDefault(c.Query("ano"), 2025)
	ref := normalizarReferenciaEco(c.Query("referencia"))
	setor := strings.TrimSpace(c.Query("setor"))
	janela := normalizarJanelaEco(c.Query("janela"))
	anoFim := parseIntDefault(c.Query("ano_fim"), 2025)

	cacheKey := fmt.Sprintf("mapa:%s|%d|%s|%s|%s|%d", metrica, ano, ref, setor, janela, anoFim)
	cacheEcoMutex.RLock()
	if cached, ok := cacheEcoData[cacheKey]; ok {
		cacheEcoMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheEcoMutex.RUnlock()

	// Mapa base de HHI e vínculos por RD no ano de referência (para enriquecer tooltips/drawer)
	anoBase := ano
	if metrica == "delta_total" || metrica == "ef_competitivo" {
		anoBase = anoFim
	}
	type rdMeta struct {
		codRD       string
		nSetores    int
		hhiNorm     float64
		vinculos    float64
		topQL       []gin.H
		valor       *float64
		massaCrit   *bool
		anoIni      int
		efEstadual  float64
		efEstrut    float64
		efCompet    float64
		deltaTotal  float64
	}
	metas := make(map[string]*rdMeta, 12)
	if rows, err := DuckDB.Query(`SELECT rd, cod_rd, n_setores, hhi_norm FROM v_eco_hhi_rd WHERE ano = ?`, anoBase); err == nil {
		for rows.Next() {
			var rName, cod string
			var ns int
			var hn float64
			if rows.Scan(&rName, &cod, &ns, &hn) == nil {
				metas[rName] = &rdMeta{codRD: cod, nSetores: ns, hhiNorm: hn, topQL: make([]gin.H, 0, 3)}
			}
		}
		rows.Close()
	}
	if rows, err := DuckDB.Query(`
		SELECT rd, SUM(valor) FROM v_eco_base_rd_setor
		WHERE ano = ? AND variavel = 'vinculos_ativos'
		GROUP BY rd
	`, anoBase); err == nil {
		for rows.Next() {
			var rName string
			var tot float64
			if rows.Scan(&rName, &tot) == nil {
				if m, ok := metas[rName]; ok {
					m.vinculos = tot
				}
			}
		}
		rows.Close()
	}
	// Top 3 QL (PE, massa crítica) por RD no anoBase para o drawer
	if rows, err := DuckDB.Query(`
		SELECT rd, setor, nm_setor, ql, valor
		FROM v_eco_ql_rd
		WHERE ano = ? AND referencia = ? AND flag_massa_critica = TRUE AND ql > 1.0
		ORDER BY rd ASC, ql DESC
	`, anoBase, ref); err == nil {
		for rows.Next() {
			var rName, sCod, sNm string
			var ql, val float64
			if rows.Scan(&rName, &sCod, &sNm, &ql, &val) == nil {
				if m, ok := metas[rName]; ok && len(m.topQL) < 3 {
					m.topQL = append(m.topQL, gin.H{"setor": sCod, "nm_setor": sNm, "ql": ql, "valor": val})
				}
			}
		}
		rows.Close()
	}

	titulo := "Concentração Setorial (HHI Normalizado)"
	unidade := "indice"
	divergente := false
	pontoRef := 0.0
	nmSetorSel := ""

	switch metrica {
	case "hhi_norm":
		titulo = fmt.Sprintf("Concentração Setorial — HHI Normalizado (%d)", ano)
		unidade = "indice"
		for _, m := range metas {
			v := m.hhiNorm
			m.valor = &v
		}
	case "n_setores":
		titulo = fmt.Sprintf("Diversidade Produtiva — Setores Ativos (%d)", ano)
		unidade = "inteiro"
		for _, m := range metas {
			v := float64(m.nSetores)
			m.valor = &v
		}
	case "ql":
		if setor == "" {
			setor = "47"
		}
		divergente = true
		pontoRef = 1.0
		unidade = "ql"
		if rows, err := DuckDB.Query(`
			SELECT rd, nm_setor, ql, flag_massa_critica
			FROM v_eco_ql_rd
			WHERE ano = ? AND referencia = ? AND setor = ?
		`, ano, ref, setor); err == nil {
			for rows.Next() {
				var rName, nm string
				var ql float64
				var mc bool
				if rows.Scan(&rName, &nm, &ql, &mc) == nil {
					if nmSetorSel == "" {
						nmSetorSel = nm
					}
					if m, ok := metas[rName]; ok {
						v := ql
						b := mc
						m.valor = &v
						m.massaCrit = &b
					}
				}
			}
			rows.Close()
		}
		if nmSetorSel != "" {
			titulo = fmt.Sprintf("QL (%s) — %s %s (%d)", ref, setor, nmSetorSel, ano)
		} else {
			titulo = fmt.Sprintf("Quociente Locacional (%s) — Setor %s (%d)", ref, setor, ano)
		}
	case "delta_total", "ef_competitivo":
		divergente = true
		pontoRef = 0.0
		unidade = "vinculos"
		var q string
		var args []interface{}
		if setor != "" {
			q = `
				SELECT rd, nm_setor, ano_ini, delta_total, ef_estadual, ef_estrutural, ef_competitivo
				FROM v_eco_shift_share_rd
				WHERE janela = ? AND ano_fim = ? AND referencia = ? AND setor = ?
			`
			args = []interface{}{janela, anoFim, ref, setor}
		} else {
			q = `
				SELECT rd, '' AS nm_setor, MIN(ano_ini) AS ano_ini,
				       SUM(delta_total), SUM(ef_estadual), SUM(ef_estrutural), SUM(ef_competitivo)
				FROM v_eco_shift_share_rd
				WHERE janela = ? AND ano_fim = ? AND referencia = ?
				GROUP BY rd
			`
			args = []interface{}{janela, anoFim, ref}
		}
		var anoIniRef int
		if rows, err := DuckDB.Query(q, args...); err == nil {
			for rows.Next() {
				var rName, nm string
				var aIni int
				var dTot, eEst, eEstr, eComp float64
				if rows.Scan(&rName, &nm, &aIni, &dTot, &eEst, &eEstr, &eComp) == nil {
					if nmSetorSel == "" && nm != "" {
						nmSetorSel = nm
					}
					if anoIniRef == 0 {
						anoIniRef = aIni
					}
					if m, ok := metas[rName]; ok {
						m.anoIni = aIni
						m.deltaTotal = dTot
						m.efEstadual = eEst
						m.efEstrut = eEstr
						m.efCompet = eComp
						var v float64
						if metrica == "ef_competitivo" {
							v = eComp
						} else {
							v = dTot
						}
						m.valor = &v
					}
				}
			}
			rows.Close()
		}
		prefixo := "Variação de Vínculos (Shift-Share)"
		if metrica == "ef_competitivo" {
			prefixo = "Efeito Competitivo (Shift-Share)"
		}
		periodoStr := fmt.Sprintf("%s, %d–%d", janela, anoIniRef, anoFim)
		if nmSetorSel != "" {
			titulo = fmt.Sprintf("%s (%s) — %s %s [%s]", prefixo, ref, setor, nmSetorSel, periodoStr)
		} else {
			titulo = fmt.Sprintf("%s (%s) — Todos os Setores [%s]", prefixo, ref, periodoStr)
		}
	}

	itens := make([]gin.H, 0, len(metas))
	for rName, m := range metas {
		item := gin.H{
			"rd":              rName,
			"cod_rd":          m.codRD,
			"n_setores":       m.nSetores,
			"hhi_norm":        m.hhiNorm,
			"vinculos_ativos": m.vinculos,
			"top_ql":          m.topQL,
		}
		if m.valor != nil {
			item["valor"] = *m.valor
		} else {
			item["valor"] = nil
		}
		if m.massaCrit != nil {
			item["flag_massa_critica"] = *m.massaCrit
		}
		if metrica == "delta_total" || metrica == "ef_competitivo" {
			item["delta_total"] = m.deltaTotal
			item["ef_estadual"] = m.efEstadual
			item["ef_estrutural"] = m.efEstrut
			item["ef_competitivo"] = m.efCompet
		}
		itens = append(itens, item)
	}
	sort.Slice(itens, func(i, j int) bool {
		return fmt.Sprintf("%v", itens[i]["cod_rd"]) < fmt.Sprintf("%v", itens[j]["cod_rd"])
	})

	res := gin.H{
		"metrica":             metrica,
		"titulo":              titulo,
		"unidade":             unidade,
		"escala_divergente":   divergente,
		"ponto_referencia":    pontoRef,
		"ano":                 anoBase,
		"referencia":          ref,
		"setor":               setor,
		"nm_setor":            nmSetorSel,
		"janela":              janela,
		"ano_fim":             anoFim,
		"itens":               itens,
		"notas_metodologicas": notasMetodologicasEconomiaRegional(),
	}

	cacheEcoMutex.Lock()
	cacheEcoData[cacheKey] = res
	cacheEcoMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// anexarMetadadosEconomiaRegional injeta os metadados oficiais de Economia Regional (QL, HHI, Shift-Share e Base Setorial) no dicionário de metadados.
func anexarMetadadosEconomiaRegional(metaMap map[string]map[string]interface{}, metaList *[]map[string]interface{}) {
	if metaList == nil {
		return
	}
	existentes := make(map[string]bool, len(*metaList))
	for _, it := range *metaList {
		if cd, ok := it["cd_indicador"].(string); ok {
			existentes[strings.ToLower(strings.TrimSpace(cd))] = true
		}
	}

	novos := []map[string]interface{}{
		{
			"cd_indicador":          "vinculos_ativos_rd",
			"nm_indicador":          "Vínculos Formais Ativos na RD (RAIS)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Absoluto",
			"unidade":               "vínculos",
			"fonte":                 "RAIS/MTE (Base dos Dados)",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Total de empregos formais com vínculo ativo em 31 de dezembro na Região de Desenvolvimento (RD), somando todas as 87 divisões da CNAE 2.0. Cobre apenas o mercado de trabalho formal (não inclui informalidade). Atenção à transição para o eSocial entre 2019 e 2022.",
			"limiar_corte":          "Série anual 2015–2025 (posições em 31/12)",
			"direcao_desejavel":     "Maior é melhor (expansão do emprego formal)",
			"formula_katex":         `V_{RD,t} = \sum_{s=1}^{87} \text{Vínculos}_{RD,s,t}`,
			"impacto_planejamento":  "Dimensiona o tamanho do mercado de trabalho formal de cada RD e serve de base de ponderação para o Quociente Locacional, HHI e Shift-Share.",
		},
		{
			"cd_indicador":          "massa_salarial_real_rd",
			"nm_indicador":          "Massa Salarial Real da RD (IPCA 2026)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Moeda (BRL)",
			"unidade":               "R$ (base IPCA 2026)",
			"fonte":                 "RAIS/MTE (Base dos Dados) + IBGE/IPCA",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Soma das remunerações formais da RD em dezembro de cada ano, corrigida pela inflação (IPCA, base 2026) para permitir comparação em poder de compra real ao longo de 2015–2025.",
			"limiar_corte":          "Valores reais deflacionados (base 2026)",
			"direcao_desejavel":     "Maior é melhor (ganho real de renda do trabalho)",
			"formula_katex":         `MSR_{RD,t} = \sum_{s} \text{MassaNominal}_{RD,s,t} \times \frac{\text{IPCA}_{2026}}{\text{IPCA}_{t}}`,
			"impacto_planejamento":  "Avalia se a geração de empregos na RD está acompanhada de ganho real de renda e qualidade salarial das ocupações.",
		},
		{
			"cd_indicador":          "n_setores_rd",
			"nm_indicador":          "Setores Econômicos Ativos na RD (CNAE 2D)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Absoluto",
			"unidade":               "divisões CNAE 2.0",
			"fonte":                 "RAIS/MTE (Base dos Dados)",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Quantidade de divisões econômicas (CNAE 2.0, 2 dígitos, de até 87 possíveis) que registraram ao menos um vínculo formal ativo na RD no ano de referência.",
			"limiar_corte":          "Escala de 0 a 87 divisões CNAE 2.0",
			"direcao_desejavel":     "Maior indica maior amplitude produtiva",
			"formula_katex":         `N_{RD,t} = \#\{s \in \text{CNAE}_{2d} : \text{Vínculos}_{RD,s,t} > 0\}`,
			"impacto_planejamento":  "Mostra a amplitude da matriz produtiva regional; RDs com poucos setores ativos ficam mais vulneráveis a choques setoriais.",
		},
		{
			"cd_indicador":          "hhi_rd",
			"nm_indicador":          "Índice de Concentração Setorial Bruto (HHI)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Índice",
			"unidade":               "índice (0 a 1)",
			"fonte":                 "RAIS/MTE (Base dos Dados) — cálculo SEPLAG/Aurora",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Índice de Hirschman-Herfindahl calculado pela soma dos quadrados das participações de cada setor CNAE no emprego formal da RD. Valores maiores indicam concentração em poucos setores.",
			"limiar_corte":          "1/N (mínimo) a 1,00 (monopólio setorial)",
			"direcao_desejavel":     "Menor indica economia mais diversificada",
			"formula_katex":         `HHI_{RD,t} = \sum_{s=1}^{N} \left(\frac{V_{RD,s,t}}{V_{RD,t}}\right)^2`,
			"impacto_planejamento":  "Diagnostica o grau de dependência produtiva da RD antes da normalização pelo número de setores.",
		},
		{
			"cd_indicador":          "hhi_norm_rd",
			"nm_indicador":          "Índice de Concentração Setorial Normalizado (HHI norm.)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Índice",
			"unidade":               "índice (0 a 1)",
			"fonte":                 "RAIS/MTE (Base dos Dados) — cálculo SEPLAG/Aurora",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Mede o grau de concentração do emprego formal da RD entre 0 (máxima diversificação) e 1 (concentração total em um setor), descontando o efeito do número de setores ativos (N). Cálculo: soma os quadrados das fatias de cada setor (HHI bruto) e normaliza pela fórmula (HHI - 1/N)/(1 - 1/N). Exemplo real (2025): Metropolitana tem 85 setores e HHI norm. = 0,0648 (mais diversificada), enquanto Sertão do Araripe tem 63 setores e HHI norm. = 0,2475.",
			"limiar_corte":          "0,00 (diversificação máxima) a 1,00 (concentração máxima)",
			"direcao_desejavel":     "Menor é melhor (maior diversificação e resiliência)",
			"formula_katex":         `HHI^*_{RD,t} = \frac{HHI_{RD,t} - \frac{1}{N}}{1 - \frac{1}{N}}`,
			"impacto_planejamento":  "Orienta políticas de diversificação econômica e redução de risco em RDs excessivamente dependentes de um único setor (como administração pública ou monocultura).",
		},
		{
			"cd_indicador":          "ql_rd",
			"nm_indicador":          "Quociente Locacional Setorial (QL)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Índice",
			"unidade":               "razão",
			"fonte":                 "RAIS/MTE (Base dos Dados) — cálculo SEPLAG/Aurora",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Mede quantas vezes um setor CNAE tem peso maior na RD em comparação à referência (PE ou BR). Cálculo simples: divide a % do setor na RD pela % do setor na referência. QL > 1,00 indica especialização regional. Exemplo real (2025, Ref. PE): no Agreste Setentrional, Vestuário (CNAE 14) responde por 10,82% dos vínculos da RD contra 1,00% em PE, gerando QL = 10,78.",
			"limiar_corte":          "QL > 1,00 (especialização relativa) | Massa crítica: ≥ 100 vínculos e ≥ 0,5% da RD",
			"direcao_desejavel":     "QL > 1,00 com massa crítica sinaliza vocação consolidada",
			"formula_katex":         `QL_{RD,s,t} = \frac{V_{RD,s,t} / V_{RD,t}}{V_{Ref,s,t} / V_{Ref,t}}`,
			"impacto_planejamento":  "Identifica cadeias produtivas e vocações regionais consolidadas ou nichos emergentes para direcionamento de infraestrutura, qualificação e incentivos.",
		},
		{
			"cd_indicador":          "flag_massa_critica_rd",
			"nm_indicador":          "Massa Crítica Setorial (Filtro QL)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Indicador Categórico",
			"unidade":               "booleano (Sim/Nicho)",
			"fonte":                 "RAIS/MTE (Base dos Dados) — cálculo SEPLAG/Aurora",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Sinaliza se o setor possui porte mínimo relevante na RD (ao menos 100 vínculos formais e participação igual ou superior a 0,5% do emprego da região), evitando que setores minúsculos distorçam o ranking de especialização.",
			"limiar_corte":          "Vínculos ≥ 100 e Participação na RD ≥ 0,5%",
			"direcao_desejavel":     "Verdadeiro para vocações consolidadas; Falso para nichos emergentes",
			"formula_katex":         `\text{MC} = (\text{Vínculos} \ge 100) \land (\text{Part}_{RD} \ge 0{,}005)`,
			"impacto_planejamento":  "Separa polos produtivos maduros de atividades embrionárias ou residuais.",
		},
		{
			"cd_indicador":          "ss_delta_total_rd",
			"nm_indicador":          "Variação Total de Vínculos (Shift-Share)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Absoluto",
			"unidade":               "vínculos (Δ no período)",
			"fonte":                 "RAIS/MTE (Base dos Dados) — cálculo SEPLAG/Aurora",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Saldo líquido de empregos formais criados ou perdidos entre o ano inicial e o final da janela móvel, decomposto em Efeito Referência (ritmo geral de PE/BR), Efeito Estrutural/Mix (dinamismo do setor na referência) e Efeito Competitivo (desempenho próprio da RD). Exemplo real (2020–2025, Ref. PE): na Metropolitana, Obras de Infraestrutura (CNAE 42) ganhou +10.094 vínculos (9.759 → 19.853), sendo +3.664 pelo Efeito Estadual, +2.946 pelo Efeito Mix e +3.484 pelo Efeito Competitivo.",
			"limiar_corte":          "Δ > 0 (expansão líquida) | Δ < 0 (retração líquida)",
			"direcao_desejavel":     "Maior é melhor (geração líquida de postos formais)",
			"formula_katex":         `\Delta V = V_{\text{fim}} - V_{\text{ini}} = E_{\text{Ref}} + E_{\text{Estrutural}} + E_{\text{Competitivo}}`,
			"impacto_planejamento":  "Mostra onde o emprego formal realmente avançou ou retraiu na região em janelas de médio prazo.",
		},
		{
			"cd_indicador":          "ss_ef_estadual_rd",
			"nm_indicador":          "Efeito Estadual / Referência (Shift-Share)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Absoluto",
			"unidade":               "vínculos",
			"fonte":                 "RAIS/MTE (Base dos Dados) — cálculo SEPLAG/Aurora",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Parcela da variação de empregos da RD explicada simplesmente pelo ritmo geral de crescimento da economia de referência (Pernambuco ou Brasil) no período.",
			"limiar_corte":          "Componente macroeconômico de referência",
			"direcao_desejavel":     "Contexto macro (positivo quando a referência cresce)",
			"formula_katex":         `E_{\text{Ref}} = V_{RD,s,\text{ini}} \times g_{\text{Ref}}`,
			"impacto_planejamento":  "Isola o quanto do desempenho regional decorreu do ciclo econômico geral do estado ou do país.",
		},
		{
			"cd_indicador":          "ss_ef_estrutural_rd",
			"nm_indicador":          "Efeito Estrutural / Mix Setorial (Shift-Share)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Absoluto",
			"unidade":               "vínculos",
			"fonte":                 "RAIS/MTE (Base dos Dados) — cálculo SEPLAG/Aurora",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Indica se a região estava previamente posicionada em setores que cresceram acima (positivo) ou abaixo (negativo) da média geral de Pernambuco/Brasil.",
			"limiar_corte":          "> 0 (mix favorável de setores) | < 0 (mix em setores lentos)",
			"direcao_desejavel":     "Maior é melhor (composição setorial dinâmica)",
			"formula_katex":         `E_{\text{Estrutural}} = V_{RD,s,\text{ini}} \times (g_{\text{Ref},s} - g_{\text{Ref}})`,
			"impacto_planejamento":  "Avalia se a estrutura produtiva herdada pela RD favorece ou freia o crescimento do emprego.",
		},
		{
			"cd_indicador":          "ss_ef_competitivo_rd",
			"nm_indicador":          "Efeito Competitivo / Diferencial (Shift-Share)",
			"subdimensao":           "Economia Regional (RD)",
			"natureza":              "Absoluto",
			"unidade":               "vínculos",
			"fonte":                 "RAIS/MTE (Base dos Dados) — cálculo SEPLAG/Aurora",
			"hiperlink":             "https://basedosdados.org/",
			"definicao_descritiva":  "Mede o desempenho próprio da RD: quanto o setor ganhou ou perdeu de participação frente ao mesmo setor na média de PE ou BR. Valores positivos revelam vantagem competitiva local.",
			"limiar_corte":          "> 0 (ganho de competitividade regional) | < 0 (perda relativa)",
			"direcao_desejavel":     "Maior é melhor (competitividade territorial)",
			"formula_katex":         `E_{\text{Competitivo}} = V_{RD,s,\text{ini}} \times (g_{RD,s} - g_{\text{Ref},s})`,
			"impacto_planejamento":  "É o principal termômetro de dinamismo local: aponta setores em que a RD está superando a média estadual/nacional e atraindo empregos.",
		},
	}

	for _, item := range novos {
		cd := strings.ToLower(strings.TrimSpace(fmt.Sprintf("%v", item["cd_indicador"])))
		if !existentes[cd] {
			*metaList = append(*metaList, item)
			existentes[cd] = true
		}
		if metaMap != nil {
			if _, ok := metaMap[cd]; !ok {
				metaMap[cd] = item
			}
		}
	}
}

// GetEconomiaRegionalComparar retorna dados comparativos consolidados para até 3 RDs.
func GetEconomiaRegionalComparar(c *gin.Context) {
	if !ecoTablesReady || DuckDB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Economia Regional não disponíveis"})
		return
	}

	rawRDs := strings.TrimSpace(c.Query("rds"))
	if rawRDs == "" {
		rawRDs = "Agreste Central,Metropolitana"
	}
	partes := strings.Split(rawRDs, ",")
	rds := make([]string, 0, 3)
	vistos := make(map[string]bool)
	for _, p := range partes {
		r := strings.TrimSpace(p)
		if r != "" && !vistos[r] {
			vistos[r] = true
			rds = append(rds, r)
			if len(rds) == 3 {
				break
			}
		}
	}
	if len(rds) == 0 {
		rds = []string{"Agreste Central", "Metropolitana"}
	}

	ano := parseIntDefault(c.Query("ano"), 2025)
	ref := normalizarReferenciaEco(c.Query("referencia"))
	janela := normalizarJanelaEco(c.Query("janela"))
	anoFim := parseIntDefault(c.Query("ano_fim"), 2025)

	cacheKey := fmt.Sprintf("comp:%s|%d|%s|%s|%d", strings.Join(rds, ";"), ano, ref, janela, anoFim)
	cacheEcoMutex.RLock()
	if cached, ok := cacheEcoData[cacheKey]; ok {
		cacheEcoMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheEcoMutex.RUnlock()

	regioes := make([]gin.H, 0, len(rds))
	for _, rd := range rds {
		// Demografia e PIB consolidados da RD
		var qtdMuns int
		var popTotal, pibTotal float64
		_ = DuckDB.QueryRow(`
			SELECT COUNT(*), COALESCE(SUM(pop_clean), 0)
			FROM v_demografia
			WHERE regiao_de_desenvolvimento = ?
		`, rd).Scan(&qtdMuns, &popTotal)

		_ = DuckDB.QueryRow(`
			WITH ult_pib AS (
				SELECT i.ibge6_clean, i.val_clean,
				       ROW_NUMBER() OVER (PARTITION BY i.ibge6_clean ORDER BY i.ano_clean DESC) AS rn
				FROM v_indicadores i
				INNER JOIN v_demografia d ON i.ibge6_clean = d.ibge6_clean
				WHERE d.regiao_de_desenvolvimento = ? AND i.sigla_clean = 'pib_1000'
			)
			SELECT COALESCE(SUM(val_clean), 0) * 1000.0
			FROM ult_pib WHERE rn = 1
		`, rd).Scan(&pibTotal)

		// Base setorial (vínculos e massa real)
		var vinculos, massaReal float64
		if rows, err := DuckDB.Query(`
			SELECT variavel, SUM(valor)
			FROM v_eco_base_rd_setor
			WHERE rd = ? AND ano = ? AND variavel IN ('vinculos_ativos', 'massa_salarial_real')
			GROUP BY variavel
		`, rd, ano); err == nil {
			for rows.Next() {
				var vr string
				var tot float64
				if rows.Scan(&vr, &tot) == nil {
					if vr == "vinculos_ativos" {
						vinculos = tot
					} else if vr == "massa_salarial_real" {
						massaReal = tot
					}
				}
			}
			rows.Close()
		}

		// HHI no ano + série 2015–2025
		var nSetores int
		var hhiNorm float64
		_ = DuckDB.QueryRow(`SELECT n_setores, hhi_norm FROM v_eco_hhi_rd WHERE rd = ? AND ano = ?`, rd, ano).Scan(&nSetores, &hhiNorm)

		hhiSerie := make([]gin.H, 0, 11)
		if rows, err := DuckDB.Query(`SELECT ano, n_setores, hhi_norm FROM v_eco_hhi_rd WHERE rd = ? ORDER BY ano ASC`, rd); err == nil {
			for rows.Next() {
				var a, ns int
				var hn float64
				if rows.Scan(&a, &ns, &hn) == nil {
					hhiSerie = append(hhiSerie, gin.H{"ano": a, "n_setores": ns, "hhi_norm": hn})
				}
			}
			rows.Close()
		}

		// Top 5 QL com massa crítica
		topQL := make([]gin.H, 0, 5)
		var espCount int
		if rows, err := DuckDB.Query(`
			SELECT setor, nm_setor, valor, ql, part_rd
			FROM v_eco_ql_rd
			WHERE rd = ? AND ano = ? AND referencia = ? AND flag_massa_critica = TRUE AND ql > 1.0
			ORDER BY ql DESC
		`, rd, ano, ref); err == nil {
			for rows.Next() {
				var s, nm string
				var val, ql, prd float64
				if rows.Scan(&s, &nm, &val, &ql, &prd) == nil {
					espCount++
					if len(topQL) < 5 {
						topQL = append(topQL, gin.H{"setor": s, "nm_setor": nm, "valor": val, "ql": ql, "part_rd": prd})
					}
				}
			}
			rows.Close()
		}

		// Totais Shift-Share + top 3 ganhos
		var anoIni int
		var dTot, eEst, eEstr, eComp float64
		_ = DuckDB.QueryRow(`
			SELECT COALESCE(MIN(ano_ini), 0), COALESCE(SUM(delta_total), 0), COALESCE(SUM(ef_estadual), 0), COALESCE(SUM(ef_estrutural), 0), COALESCE(SUM(ef_competitivo), 0)
			FROM v_eco_shift_share_rd
			WHERE rd = ? AND janela = ? AND ano_fim = ? AND referencia = ?
		`, rd, janela, anoFim, ref).Scan(&anoIni, &dTot, &eEst, &eEstr, &eComp)

		regioes = append(regioes, gin.H{
			"rd":                        rd,
			"qtd_municipios":            qtdMuns,
			"populacao":                 popTotal,
			"pib_total":                 pibTotal,
			"vinculos_ativos":           vinculos,
			"massa_salarial_real":       massaReal,
			"n_setores":                 nSetores,
			"hhi_norm":                  hhiNorm,
			"setores_especializados_mc": espCount,
			"hhi_serie":                 hhiSerie,
			"top_ql":                    topQL,
			"shift_share": gin.H{
				"ano_ini":        anoIni,
				"ano_fim":        anoFim,
				"delta_total":    dTot,
				"ef_estadual":    eEst,
				"ef_estrutural":  eEstr,
				"ef_competitivo": eComp,
			},
		})
	}

	res := gin.H{
		"ano":        ano,
		"referencia": ref,
		"janela":     janela,
		"ano_fim":    anoFim,
		"regioes":    regioes,
	}

	cacheEcoMutex.Lock()
	cacheEcoData[cacheKey] = res
	cacheEcoMutex.Unlock()

	c.JSON(http.StatusOK, res)
}
