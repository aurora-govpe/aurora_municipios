package handlers

import (
	"database/sql"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

var (
	cacheRedesMutex  sync.RWMutex
	cacheRedesData   = make(map[string]gin.H)
	redesTablesReady bool
)

// ResetRedesCache limpa o cache em memória do módulo Pernambuco em Rede.
func ResetRedesCache() {
	cacheRedesMutex.Lock()
	defer cacheRedesMutex.Unlock()
	cacheRedesData = make(map[string]gin.H)
}

func resolveRedesParquetPath(filename string) (string, bool) {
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

// InitRedesData carrega as tabelas Gold do estudo Pernambuco em Rede no DuckDB em RAM.
func InitRedesData(db *sql.DB) {
	if db == nil {
		return
	}
	ResetRedesCache()

	specs := []struct {
		table   string
		file    string
		selectQ string
		indexes []string
	}{
		{
			table:   "v_painel_redes_mun",
			file:    "painel_redes_municipios_pe.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(ibge6 AS VARCHAR), 1, 6) AS ibge6_clean FROM read_parquet('%s')",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_redes_mun_ibge6 ON v_painel_redes_mun (ibge6_clean)",
				"CREATE INDEX IF NOT EXISTS idx_redes_mun_rede ON v_painel_redes_mun (rede_imediata)",
			},
		},
		{
			table:   "v_painel_redes_imediata",
			file:    "painel_redes_imediata_pe.parquet",
			selectQ: "SELECT * FROM read_parquet('%s')",
		},
		{
			table:   "v_redes_particao",
			file:    "regic_redes_particao_pe.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(ibge6 AS VARCHAR), 1, 6) AS ibge6_clean FROM read_parquet('%s')",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_redes_part_ibge6 ON v_redes_particao (ibge6_clean)",
			},
		},
		{
			table:   "v_redes_tematicas",
			file:    "regic_redes_tematicas_pe.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(ibge6 AS VARCHAR), 1, 6) AS ibge6_clean FROM read_parquet('%s')",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_redes_tem_ibge6 ON v_redes_tematicas (ibge6_clean, tema)",
			},
		},
		{
			table:   "v_redes_resumo",
			file:    "regic_redes_resumo_pe.parquet",
			selectQ: "SELECT * FROM read_parquet('%s')",
		},
		{
			table:   "v_redes_aderencia",
			file:    "regic_aderencia_divisoes_pe.parquet",
			selectQ: "SELECT * FROM read_parquet('%s')",
		},
		{
			table:   "v_redes_alcance",
			file:    "regic_alcance_polos_pe.parquet",
			selectQ: "SELECT * FROM read_parquet('%s')",
		},
		{
			table:   "v_sih_fluxos_od",
			file:    "saude_sih_fluxos_od_pe.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(ibge6_res AS VARCHAR), 1, 6) AS ibge6_orig, SUBSTR(CAST(ibge6_mov AS VARCHAR), 1, 6) AS ibge6_dest FROM read_parquet('%s')",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_sih_od_orig ON v_sih_fluxos_od (ibge6_orig)",
				"CREATE INDEX IF NOT EXISTS idx_sih_od_dest ON v_sih_fluxos_od (ibge6_dest)",
			},
		},
		{
			table:   "v_cnes_hospitais",
			file:    "saude_cnes_estabelecimentos_pe.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(ibge6 AS VARCHAR), 1, 6) AS ibge6_clean FROM read_parquet('%s')",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_cnes_hosp_ibge6 ON v_cnes_hospitais (ibge6_clean)",
			},
		},
		{
			table:   "v_cnes_habilitacoes",
			file:    "saude_cnes_habilitacoes_pe.parquet",
			selectQ: "SELECT * FROM read_parquet('%s')",
		},
		{
			table:   "v_eco_matriz_filial",
			file:    "economia_rede_matriz_filial_pe.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(ibge7_matriz AS VARCHAR), 1, 6) AS ibge6_orig, SUBSTR(CAST(ibge7_filial AS VARCHAR), 1, 6) AS ibge6_dest FROM read_parquet('%s')",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_eco_mf_orig ON v_eco_matriz_filial (ibge6_orig)",
				"CREATE INDEX IF NOT EXISTS idx_eco_mf_dest ON v_eco_matriz_filial (ibge6_dest)",
			},
		},
		{
			table:   "v_redes_gestao",
			file:    "regic_fluxos_gestao_territorio_pe.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(origem AS VARCHAR), 1, 6) AS ibge6_orig, SUBSTR(CAST(destino AS VARCHAR), 1, 6) AS ibge6_dest FROM read_parquet('%s')",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_gestao_orig ON v_redes_gestao (ibge6_orig)",
				"CREATE INDEX IF NOT EXISTS idx_gestao_dest ON v_redes_gestao (ibge6_dest)",
			},
		},
		{
			table:   "v_edu_sup_areas",
			file:    "educacao_superior_areas_redes_pe.parquet",
			selectQ: "SELECT * FROM read_parquet('%s')",
		},
		{
			table:   "v_censo_genero",
			file:    "df_censo2022_genero_domicilios_pe.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(ibge6 AS VARCHAR), 1, 6) AS ibge6_clean FROM read_parquet('%s')",
		},
		{
			table:   "v_rede_regic_coords",
			file:    "rede_regic_municipios.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(ibge6 AS VARCHAR), 1, 6) AS ibge6_clean FROM read_parquet('%s')",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_regic_coords_ibge6 ON v_rede_regic_coords (ibge6_clean)",
			},
		},
		{
			table:   "v_redes_divisoes_mun",
			file:    "regic_divisoes_municipios_pe.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(ibge6 AS VARCHAR), 1, 6) AS ibge6_clean FROM read_parquet('%s')",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_redes_div_ibge6 ON v_redes_divisoes_mun (ibge6_clean)",
			},
		},
		{
			table:   "v_edu_ies_campus",
			file:    "educacao_ies_campus_pe.parquet",
			selectQ: "SELECT *, SUBSTR(CAST(ibge6 AS VARCHAR), 1, 6) AS ibge6_clean FROM read_parquet('%s')",
			indexes: []string{
				"CREATE INDEX IF NOT EXISTS idx_edu_ies_ibge6 ON v_edu_ies_campus (ibge6_clean)",
			},
		},
	}

	loaded := 0
	for _, sp := range specs {
		p, ok := resolveRedesParquetPath(sp.file)
		if !ok {
			log.Printf("⚠️ [Redes] Arquivo %s não encontrado (%s).", sp.file, p)
			continue
		}
		q := fmt.Sprintf("CREATE OR REPLACE TABLE %s AS "+sp.selectQ, sp.table, p)
		if _, err := db.Exec(q); err != nil {
			log.Printf("⚠️ [Redes] Erro ao carregar %s (%s): %v", sp.table, p, err)
			continue
		}
		for _, idx := range sp.indexes {
			if _, err := db.Exec(idx); err != nil {
				log.Printf("⚠️ [Redes] Aviso ao criar índice em %s: %v", sp.table, err)
			}
		}
		loaded++
	}

	redesTablesReady = loaded >= 2
	log.Printf("✅ [Redes] Pernambuco em Rede inicializado (%d/%d tabelas carregadas).", loaded, len(specs))
}

func queryRowsToMaps(query string, args ...interface{}) ([]map[string]interface{}, error) {
	rows, err := DuckDB.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	cols, err := rows.Columns()
	if err != nil {
		return nil, err
	}

	var result []map[string]interface{}
	for rows.Next() {
		vals := make([]interface{}, len(cols))
		ptrs := make([]interface{}, len(cols))
		for i := range cols {
			ptrs[i] = &vals[i]
		}
		if err := rows.Scan(ptrs...); err != nil {
			continue
		}
		rowMap := make(map[string]interface{}, len(cols))
		for i, col := range cols {
			v := vals[i]
			switch tv := v.(type) {
			case []byte:
				rowMap[col] = string(tv)
			default:
				rowMap[col] = tv
			}
		}
		result = append(result, rowMap)
	}
	if result == nil {
		result = []map[string]interface{}{}
	}
	return result, nil
}

// GetRedesResumo retorna a tabela consolidada das 25 redes imediatas + resumo 2011->2018 + alcance dos polos.
func GetRedesResumo(c *gin.Context) {
	if !redesTablesReady {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Pernambuco em Rede não carregadas"})
		return
	}

	cacheRedesMutex.RLock()
	if cached, ok := cacheRedesData["resumo"]; ok {
		cacheRedesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRedesMutex.RUnlock()

	redes, err := queryRowsToMaps(`
		SELECT p.*,
		       r.rede_id,
		       r.cidade_polo,
		       r.nucleo_ibge7,
		       r.hierarquia_2018,
		       r.hierarquia_2007,
		       r.n_membros_2018,
		       r.n_membros_2011,
		       r.km_medio_rede
		FROM v_painel_redes_imediata p
		LEFT JOIN v_redes_resumo r ON p.rede_imediata = r.rede_nome
		ORDER BY p.pop_2022 DESC
	`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	alcance, _ := queryRowsToMaps(`
		WITH coords_pe AS (
			SELECT LOWER(TRIM(nome_mun)) AS nm_key,
			       FIRST(ibge6_clean) AS ibge6_clean,
			       FIRST(longitude) AS longitude,
			       FIRST(latitude) AS latitude
			FROM v_rede_regic_coords
			WHERE uf = 'PE' AND longitude IS NOT NULL
			GROUP BY 1
		)
		SELECT a.*,
		       c.ibge6_clean,
		       c.longitude,
		       c.latitude
		FROM v_redes_alcance a
		LEFT JOIN coords_pe c
		  ON LOWER(TRIM(SPLIT_PART(SPLIT_PART(a.centro_urbano, ' (', 1), '–', 1))) = c.nm_key
		ORDER BY a.pop_100km DESC
	`)

	resp := gin.H{
		"redes":   redes,
		"alcance": alcance,
	}

	cacheRedesMutex.Lock()
	cacheRedesData["resumo"] = resp
	cacheRedesMutex.Unlock()

	c.JSON(http.StatusOK, resp)
}

// GetRedesMunicipios retorna o painel municipal unificado (185 municípios) do Pernambuco em Rede.
func GetRedesMunicipios(c *gin.Context) {
	if !redesTablesReady {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Pernambuco em Rede não carregadas"})
		return
	}

	cacheRedesMutex.RLock()
	if cached, ok := cacheRedesData["municipios_all"]; ok {
		cacheRedesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRedesMutex.RUnlock()

	muns, err := queryRowsToMaps(`
		WITH sih_ret AS (
			SELECT ibge6_orig AS ibge6_clean,
			       SUM(CASE WHEN ibge6_orig = ibge6_dest THEN n_internacoes ELSE 0 END) * 100.0 / NULLIF(SUM(n_internacoes), 0) AS retencao_local_pct,
			       SUM(CASE WHEN complexidade = 'media' AND ibge6_orig = ibge6_dest THEN n_internacoes ELSE 0 END) * 100.0 / NULLIF(SUM(CASE WHEN complexidade = 'media' THEN n_internacoes ELSE 0 END), 0) AS retencao_media_local_pct,
			       SUM(CASE WHEN complexidade = 'alta' AND ibge6_orig = ibge6_dest THEN n_internacoes ELSE 0 END) * 100.0 / NULLIF(SUM(CASE WHEN complexidade = 'alta' THEN n_internacoes ELSE 0 END), 0) AS retencao_alta_local_pct
			FROM v_sih_fluxos_od
			WHERE res_pe = TRUE
			GROUP BY 1
		)
		SELECT m.*,
		       ROUND(COALESCE(s.retencao_local_pct, 0.0), 1) AS retencao_local_pct,
		       ROUND(COALESCE(s.retencao_media_local_pct, 0.0), 1) AS retencao_media_local_pct,
		       ROUND(COALESCE(s.retencao_alta_local_pct, 0.0), 1) AS retencao_alta_local_pct
		FROM v_painel_redes_mun m
		LEFT JOIN sih_ret s ON m.ibge6_clean = s.ibge6_clean
		ORDER BY m.municipio ASC
	`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	resp := gin.H{
		"municipios": muns,
		"total":      len(muns),
	}

	cacheRedesMutex.Lock()
	cacheRedesData["municipios_all"] = resp
	cacheRedesMutex.Unlock()

	c.JSON(http.StatusOK, resp)
}

// GetRedesMunicipioDetalhe retorna os detalhes de redes temáticas, hospitais e principais fluxos SUS de um município.
func GetRedesMunicipioDetalhe(c *gin.Context) {
	if !redesTablesReady {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Pernambuco em Rede não carregadas"})
		return
	}
	ibge6 := strings.TrimSpace(c.Param("ibge6"))
	if len(ibge6) >= 6 {
		ibge6 = ibge6[:6]
	}
	if len(ibge6) != 6 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "ibge6 inválido"})
		return
	}

	cacheKey := "mun_" + ibge6
	cacheRedesMutex.RLock()
	if cached, ok := cacheRedesData[cacheKey]; ok {
		cacheRedesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRedesMutex.RUnlock()

	perfilRows, _ := queryRowsToMaps(`SELECT * FROM v_painel_redes_mun WHERE ibge6_clean = ? LIMIT 1`, ibge6)
	var perfil interface{}
	if len(perfilRows) > 0 {
		perfil = perfilRows[0]
	}

	tematicas, _ := queryRowsToMaps(`
		SELECT tema, destino_tema, rede_reg_tema, criterio_tema, sem_destino, dist_destino_km
		FROM v_redes_tematicas
		WHERE ibge6_clean = ?
		ORDER BY tema ASC
	`, ibge6)

	hospitais, _ := queryRowsToMaps(`
		SELECT cnes, nome_hosp, tipo_hosp, leitos_total, leitos_sus, leitos_uti_sus,
		       n_grupos_alta_complexidade, grupos_alta_complexidade, equipamentos_sus
		FROM v_cnes_hospitais
		WHERE ibge6_clean = ?
		ORDER BY leitos_sus DESC
	`, ibge6)

	saidasSIH, _ := queryRowsToMaps(`
		SELECT f.ibge6_dest AS ibge6_destino,
		       COALESCE(c.nome_mun, f.ibge6_dest) AS destino_nome,
		       COALESCE(c.uf, '') AS destino_uf,
		       SUM(f.n_internacoes) AS internacoes,
		       SUM(f.valor_total_reais) AS valor_total
		FROM v_sih_fluxos_od f
		LEFT JOIN v_rede_regic_coords c ON f.ibge6_dest = c.ibge6_clean
		WHERE f.ibge6_orig = ? AND f.ibge6_dest != ?
		GROUP BY 1, 2, 3
		ORDER BY internacoes DESC
		LIMIT 8
	`, ibge6, ibge6)

	entradasSIH, _ := queryRowsToMaps(`
		SELECT f.ibge6_orig AS ibge6_origem,
		       COALESCE(c.nome_mun, f.ibge6_orig) AS origem_nome,
		       COALESCE(c.uf, '') AS origem_uf,
		       SUM(f.n_internacoes) AS internacoes,
		       SUM(f.valor_total_reais) AS valor_total
		FROM v_sih_fluxos_od f
		LEFT JOIN v_rede_regic_coords c ON f.ibge6_orig = c.ibge6_clean
		WHERE f.ibge6_dest = ? AND f.ibge6_orig != ?
		GROUP BY 1, 2, 3
		ORDER BY internacoes DESC
		LIMIT 8
	`, ibge6, ibge6)

	resp := gin.H{
		"ibge6":        ibge6,
		"perfil":       perfil,
		"tematicas":    tematicas,
		"hospitais":    hospitais,
		"saidas_sih":   saidasSIH,
		"entradas_sih": entradasSIH,
	}

	cacheRedesMutex.Lock()
	cacheRedesData[cacheKey] = resp
	cacheRedesMutex.Unlock()

	c.JSON(http.StatusOK, resp)
}

// GetRedesFluxos retorna arcos Origem-Destino georreferenciados para SIH/SUS, 8 Redes Temáticas, CNPJ ou Gestão do Território.
func GetRedesFluxos(c *gin.Context) {
	if !redesTablesReady {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Pernambuco em Rede não carregadas"})
		return
	}

	tipo := strings.ToLower(strings.TrimSpace(c.DefaultQuery("tipo", "sih")))
	subtipo := strings.ToLower(strings.TrimSpace(c.DefaultQuery("subtipo", "")))
	ibge6 := strings.TrimSpace(c.Query("ibge6"))
	if len(ibge6) >= 6 {
		ibge6 = ibge6[:6]
	}
	rd := strings.TrimSpace(c.Query("rd"))
	rede := strings.TrimSpace(c.Query("rede"))
	orgao := strings.TrimSpace(c.Query("orgao"))

	minValor := 0.0
	if mvStr := strings.TrimSpace(c.Query("min_valor")); mvStr != "" {
		if mv, err := strconv.ParseFloat(mvStr, 64); err == nil && mv > 0 {
			minValor = mv
		}
	}

	limit := 350
	if lStr := strings.TrimSpace(c.Query("limit")); lStr != "" {
		if lVal, err := strconv.Atoi(lStr); err == nil && lVal > 0 && lVal <= 1500 {
			limit = lVal
		}
	}

	cacheKey := fmt.Sprintf("fluxos|%s|%s|%s|%s|%s|%s|%.2f|%d", tipo, subtipo, ibge6, rd, rede, orgao, minValor, limit)
	cacheRedesMutex.RLock()
	if cached, ok := cacheRedesData[cacheKey]; ok {
		cacheRedesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRedesMutex.RUnlock()

	// Filtro opcional por conjunto de municípios (RD ou Rede)
	var munFilterSQL string
	var filterArgs []interface{}
	if rd != "" {
		munFilterSQL = "SELECT ibge6_clean FROM v_painel_redes_mun WHERE regiao_de_desenvolvimento = ?"
		filterArgs = append(filterArgs, rd)
	} else if rede != "" {
		munFilterSQL = "SELECT ibge6_clean FROM v_painel_redes_mun WHERE rede_imediata = ?"
		filterArgs = append(filterArgs, rede)
	}

	var arcos []map[string]interface{}
	var err error

	switch tipo {
	case "sih":
		var where []string
		var args []interface{}
		where = append(where, "f.ibge6_orig != f.ibge6_dest")

		switch subtipo {
		case "media":
			where = append(where, "f.complexidade = 'media'")
		case "alta":
			where = append(where, "f.complexidade = 'alta'")
		case "parto":
			where = append(where, "f.is_parto = TRUE")
		case "parto_ar":
			where = append(where, "f.parto_alto_risco = TRUE")
		}

		if ibge6 != "" {
			where = append(where, "(f.ibge6_orig = ? OR f.ibge6_dest = ?)")
			args = append(args, ibge6, ibge6)
		} else if munFilterSQL != "" {
			where = append(where, fmt.Sprintf("(f.ibge6_orig IN (%s) OR f.ibge6_dest IN (%s))", munFilterSQL, munFilterSQL))
			args = append(args, filterArgs...)
			args = append(args, filterArgs...)
		}

		q := fmt.Sprintf(`
			SELECT f.ibge6_orig, f.ibge6_dest,
			       co.nome_mun AS orig_nome, co.uf AS orig_uf, co.longitude AS orig_lon, co.latitude AS orig_lat,
			       cd.nome_mun AS dest_nome, cd.uf AS dest_uf, cd.longitude AS dest_lon, cd.latitude AS dest_lat,
			       SUM(f.n_internacoes) AS valor,
			       SUM(f.valor_total_reais) AS valor_reais
			FROM v_sih_fluxos_od f
			JOIN v_rede_regic_coords co ON f.ibge6_orig = co.ibge6_clean
			JOIN v_rede_regic_coords cd ON f.ibge6_dest = cd.ibge6_clean
			WHERE %s
			  AND co.longitude IS NOT NULL AND cd.longitude IS NOT NULL
			GROUP BY 1,2,3,4,5,6,7,8,9,10
			ORDER BY valor DESC
			LIMIT %d
		`, strings.Join(where, " AND "), limit)
		arcos, err = queryRowsToMaps(q, args...)

	case "tematica":
		var where []string
		var args []interface{}
		where = append(where, "t.destino_tema IS NOT NULL", "t.destino_tema != ''", "t.municipio != t.destino_tema")
		if subtipo != "" && subtipo != "todas" {
			where = append(where, "t.tema = ?")
			args = append(args, subtipo)
		} else {
			where = append(where, "t.tema = 'saude_alta'")
		}
		if ibge6 != "" {
			where = append(where, "(t.ibge6_clean = ? OR cd.ibge6_clean = ?)")
			args = append(args, ibge6, ibge6)
		} else if munFilterSQL != "" {
			where = append(where, fmt.Sprintf("t.ibge6_clean IN (%s)", munFilterSQL))
			args = append(args, filterArgs...)
		}

		q := fmt.Sprintf(`
			WITH coords_nome AS (
				SELECT LOWER(TRIM(nome_mun)) AS nm_key,
				       FIRST(ibge6_clean) AS ibge6_clean,
				       FIRST(nome_mun) AS nome_mun,
				       FIRST(uf) AS uf,
				       FIRST(longitude) AS longitude,
				       FIRST(latitude) AS latitude
				FROM v_rede_regic_coords
				WHERE longitude IS NOT NULL
				GROUP BY LOWER(TRIM(nome_mun))
			)
			SELECT t.ibge6_clean AS ibge6_orig,
			       cd.ibge6_clean AS ibge6_dest,
			       co.nome_mun AS orig_nome, co.uf AS orig_uf, co.longitude AS orig_lon, co.latitude AS orig_lat,
			       cd.nome_mun AS dest_nome, cd.uf AS dest_uf, cd.longitude AS dest_lon, cd.latitude AS dest_lat,
			       t.tema,
			       COALESCE(t.dist_destino_km, 0.0) AS dist_km,
			       1 AS valor
			FROM v_redes_tematicas t
			JOIN v_rede_regic_coords co ON t.ibge6_clean = co.ibge6_clean
			JOIN coords_nome cd ON LOWER(TRIM(SPLIT_PART(t.destino_tema, ' (', 1))) = cd.nm_key
			WHERE %s
			  AND co.longitude IS NOT NULL AND cd.longitude IS NOT NULL
			  AND t.ibge6_clean != cd.ibge6_clean
			LIMIT %d
		`, strings.Join(where, " AND "), limit)
		arcos, err = queryRowsToMaps(q, args...)

	case "cnpj":
		var where []string
		var args []interface{}
		where = append(where, "f.ibge6_orig != f.ibge6_dest")
		if ibge6 != "" {
			where = append(where, "(f.ibge6_orig = ? OR f.ibge6_dest = ?)")
			args = append(args, ibge6, ibge6)
		} else if munFilterSQL != "" {
			where = append(where, fmt.Sprintf("(f.ibge6_orig IN (%s) OR f.ibge6_dest IN (%s))", munFilterSQL, munFilterSQL))
			args = append(args, filterArgs...)
			args = append(args, filterArgs...)
		}

		q := fmt.Sprintf(`
			SELECT f.ibge6_orig, f.ibge6_dest,
			       co.nome_mun AS orig_nome, co.uf AS orig_uf, co.longitude AS orig_lon, co.latitude AS orig_lat,
			       cd.nome_mun AS dest_nome, cd.uf AS dest_uf, cd.longitude AS dest_lon, cd.latitude AS dest_lat,
			       SUM(f.n_filiais) AS valor,
			       SUM(f.capital_total_filiais) AS capital_total
			FROM v_eco_matriz_filial f
			JOIN v_rede_regic_coords co ON f.ibge6_orig = co.ibge6_clean
			JOIN v_rede_regic_coords cd ON f.ibge6_dest = cd.ibge6_clean
			WHERE %s
			  AND co.longitude IS NOT NULL AND cd.longitude IS NOT NULL
			GROUP BY 1,2,3,4,5,6,7,8,9,10
			ORDER BY valor DESC
			LIMIT %d
		`, strings.Join(where, " AND "), limit)
		arcos, err = queryRowsToMaps(q, args...)

	case "gestao":
		var where []string
		var args []interface{}
		where = append(where, "f.ibge6_orig != f.ibge6_dest")
		if subtipo != "" && subtipo != "todos" {
			where = append(where, "f.tipo_fluxo = ?")
			args = append(args, subtipo)
		}
		if orgao != "" {
			where = append(where, "f.orgao = ?")
			args = append(args, orgao)
		}
		if ibge6 != "" {
			where = append(where, "(f.ibge6_orig = ? OR f.ibge6_dest = ?)")
			args = append(args, ibge6, ibge6)
		} else if munFilterSQL != "" {
			where = append(where, fmt.Sprintf("(f.ibge6_orig IN (%s) OR f.ibge6_dest IN (%s))", munFilterSQL, munFilterSQL))
			args = append(args, filterArgs...)
			args = append(args, filterArgs...)
		}

		q := fmt.Sprintf(`
			SELECT f.ibge6_orig, f.ibge6_dest,
			       co.nome_mun AS orig_nome, co.uf AS orig_uf, co.longitude AS orig_lon, co.latitude AS orig_lat,
			       cd.nome_mun AS dest_nome, cd.uf AS dest_uf, cd.longitude AS dest_lon, cd.latitude AS dest_lat,
			       SUM(f.intensidade) AS valor
			FROM v_redes_gestao f
			JOIN v_rede_regic_coords co ON f.ibge6_orig = co.ibge6_clean
			JOIN v_rede_regic_coords cd ON f.ibge6_dest = cd.ibge6_clean
			WHERE %s
			  AND co.longitude IS NOT NULL AND cd.longitude IS NOT NULL
			GROUP BY 1,2,3,4,5,6,7,8,9,10
			ORDER BY valor DESC
			LIMIT %d
		`, strings.Join(where, " AND "), limit)
		arcos, err = queryRowsToMaps(q, args...)

	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "tipo de fluxo inválido"})
		return
	}

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Marca direção em relação ao ibge6 selecionado e aplica limiar mínimo (min_valor)
	var filteredArcos []map[string]interface{}
	for _, a := range arcos {
		if minValor > 0 {
			vNum := 0.0
			switch tv := a["valor"].(type) {
			case float64:
				vNum = tv
			case int64:
				vNum = float64(tv)
			case int32:
				vNum = float64(tv)
			case int:
				vNum = float64(tv)
			}
			if vNum < minValor {
				continue
			}
		}
		orig, _ := a["ibge6_orig"].(string)
		dest, _ := a["ibge6_dest"].(string)
		if ibge6 != "" {
			if dest == ibge6 {
				a["direcao"] = "entrada"
			} else if orig == ibge6 {
				a["direcao"] = "saida"
			} else {
				a["direcao"] = "neutro"
			}
		} else {
			a["direcao"] = "neutro"
		}
		filteredArcos = append(filteredArcos, a)
	}
	if filteredArcos == nil {
		filteredArcos = []map[string]interface{}{}
	}

	resp := gin.H{
		"tipo":    tipo,
		"subtipo": subtipo,
		"total":   len(filteredArcos),
		"arcos":   filteredArcos,
	}

	cacheRedesMutex.Lock()
	cacheRedesData[cacheKey] = resp
	cacheRedesMutex.Unlock()

	c.JSON(http.StatusOK, resp)
}

// GetRedesAderencia retorna a matriz de aderência entre divisões territoriais (27x27).
func GetRedesAderencia(c *gin.Context) {
	if !redesTablesReady {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Pernambuco em Rede não carregadas"})
		return
	}
	origemKey := strings.TrimSpace(c.Query("origem"))
	var rows []map[string]interface{}
	var err error
	if origemKey != "" {
		rows, err = queryRowsToMaps(`
			SELECT * FROM v_redes_aderencia
			WHERE divisao_origem_key = ?
			ORDER BY pct_populacao_match DESC
		`, origemKey)
	} else {
		rows, err = queryRowsToMaps(`
			SELECT * FROM v_redes_aderencia
			WHERE divisao_origem_key IN ('rd', 'saude', 'gre', 'fiscal', 'r18i', 'r18r')
			ORDER BY divisao_origem_key, pct_populacao_match DESC
		`)
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"aderencia": rows})
}

// GetRedesEducacaoSuperiorAreas retorna a oferta por área Cine/OCDE e modalidade por rede imediata.
func GetRedesEducacaoSuperiorAreas(c *gin.Context) {
	if !redesTablesReady {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Pernambuco em Rede não carregadas"})
		return
	}
	rede := strings.TrimSpace(c.Query("rede"))
	var rows []map[string]interface{}
	var err error
	if rede != "" {
		rows, err = queryRowsToMaps(`
			SELECT * FROM v_edu_sup_areas
			WHERE rede_imediata = ?
			ORDER BY matriculas DESC
		`, rede)
	} else {
		rows, err = queryRowsToMaps(`
			SELECT area_cine, modalidade, SUM(cursos) AS cursos, SUM(matriculas) AS matriculas, SUM(concluintes) AS concluintes
			FROM v_edu_sup_areas
			GROUP BY 1, 2
			ORDER BY matriculas DESC
		`)
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"areas": rows})
}

// GetRedesRecorte retorna a síntese de Pernambuco em Rede agregada para qualquer recorte da aba Regiões.
func GetRedesRecorte(c *gin.Context) {
	if !redesTablesReady {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Pernambuco em Rede não carregadas"})
		return
	}

	tipo := strings.ToLower(strings.TrimSpace(c.DefaultQuery("tipo", "rd")))
	valor := strings.TrimSpace(c.Query("valor"))
	if valor == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "valor do recorte obrigatório"})
		return
	}

	cacheKey := fmt.Sprintf("recorte|%s|%s", tipo, valor)
	cacheRedesMutex.RLock()
	if cached, ok := cacheRedesData[cacheKey]; ok {
		cacheRedesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRedesMutex.RUnlock()

	var ibges []string
	if tipo == "consorcio" {
		consorciosData := carregarConsorciosPE()
		for _, it := range consorciosData {
			if strings.EqualFold(it.Consorcio, valor) ||
				(it.SiglaConsorcio != "" && strings.EqualFold(it.SiglaConsorcio, valor)) ||
				strings.Contains(strings.ToLower(it.Consorcio), strings.ToLower(valor)) {
				ib := fmt.Sprintf("%d", it.CodMunicipioIBGE)
				if len(ib) >= 6 {
					ibges = append(ibges, ib[:6])
				}
			}
		}
	} else {
		colMap := map[string]string{
			"rd":                           "regiao_de_desenvolvimento",
			"regiao_de_saude":              "regiao_de_saude",
			"gerencia_regional_de_educacao": "gerencia_regional_de_educacao",
			"regiao_fiscal":                "regiao_fiscal_aurora",
			"macrorregiao":                 "macrorregiao_aurora",
			"hierarquia_regic":             "hierarquia_regic_aurora",
			"rede_imediata":                "rede_imediata",
			"rede_regional":                "rede_regional",
		}
		if col, ok := colMap[tipo]; ok {
			rRows, err := DuckDB.Query(fmt.Sprintf(`SELECT ibge6_clean FROM v_painel_redes_mun WHERE TRIM(CAST(%s AS VARCHAR)) = ?`, col), valor)
			if err == nil {
				for rRows.Next() {
					var s string
					if rRows.Scan(&s) == nil && s != "" {
						ibges = append(ibges, s)
					}
				}
				rRows.Close()
			}
		} else {
			regDef, found := buscarRegionalizacaoDef(tipo)
			if found && regDef.Column != "" {
				rRows, err := DuckDB.Query(fmt.Sprintf(`SELECT ibge6_clean FROM v_demografia WHERE TRIM(CAST(%s AS VARCHAR)) = ?`, regDef.Column), valor)
				if err == nil {
					for rRows.Next() {
						var s string
						if rRows.Scan(&s) == nil && s != "" {
							ibges = append(ibges, s)
						}
					}
					rRows.Close()
				}
			}
		}
	}

	if len(ibges) == 0 {
		c.JSON(http.StatusOK, gin.H{"tipo": tipo, "valor": valor, "n_municipios": 0})
		return
	}

	ph := make([]string, len(ibges))
	args := make([]interface{}, len(ibges))
	for i, id := range ibges {
		ph[i] = "?"
		args[i] = id
	}
	inClause := strings.Join(ph, ", ")

	aggRows, err := queryRowsToMaps(fmt.Sprintf(`
		SELECT COUNT(*) AS n_municipios,
		       SUM(COALESCE(pop_2022, 0)) AS pop_2022,
		       SUM(CASE WHEN isolado_60km THEN 1 ELSE 0 END) AS n_mun_isolados_60km,
		       SUM(CASE WHEN isolado_60km THEN COALESCE(pop_2022, 0) ELSE 0 END) AS pop_isolada_60km,
		       SUM(CASE WHEN COALESCE(bypass_centro_3_mais, 0) = 1 THEN 1 ELSE 0 END) AS n_mun_bypass,
		       AVG(dist_centro_3_mais_km) AS dist_med_c3_km,
		       SUM(COALESCE(internacoes_total, 0)) AS internacoes_total,
		       SUM(COALESCE(icsap_total, 0)) AS icsap_total,
		       SUM(COALESCE(partos_total, 0)) AS partos_total,
		       SUM(COALESCE(partos_alto_risco, 0)) AS partos_alto_risco,
		       SUM(COALESCE(n_hospitais_sus, 0)) AS n_hospitais_sus,
		       SUM(COALESCE(leitos_sus, 0)) AS leitos_sus,
		       SUM(COALESCE(leitos_uti_sus, 0)) AS leitos_uti_sus,
		       ROUND(AVG(saude_m_tempo_med_min), 0) AS saude_m_tempo_med_min,
		       ROUND(AVG(saude_a_tempo_med_min), 0) AS saude_a_tempo_med_min,
		       ROUND(SUM(COALESCE(pop_2022, 0) * COALESCE(pct_agua_rede, 0)) / NULLIF(SUM(CASE WHEN pct_agua_rede IS NOT NULL THEN pop_2022 ELSE 0 END), 0), 1) AS pct_agua_cadunico,
		       ROUND(SUM(COALESCE(pop_2022, 0) * COALESCE(pct_esgoto_rede, 0)) / NULLIF(SUM(CASE WHEN pct_esgoto_rede IS NOT NULL THEN pop_2022 ELSE 0 END), 0), 1) AS pct_esgoto_cadunico,
		       AVG(ideb_5ano) AS ideb_5ano_med,
		       AVG(ideb_9ano) AS ideb_9ano_med,
		       SUM(COALESCE(n_ies_ofertantes, 0)) AS n_ies_ofertantes_soma,
		       SUM(COALESCE(matriculas_sup_total, 0)) AS matriculas_sup_total,
		       SUM(COALESCE(matriculas_sup_pres, 0)) AS matriculas_sup_pres,
		       SUM(COALESCE(matriculas_sup_ead, 0)) AS matriculas_sup_ead,
		       SUM(COALESCE(total_ativas, 0)) AS total_ativas,
		       SUM(COALESCE(total_mei, 0)) AS total_mei,
		       SUM(COALESCE(rais_empregos, 0)) AS rais_empregos,
		       SUM(COALESCE(pib_2023_mil, 0)) AS pib_2023_mil,
		       SUM(COALESCE(pop_2022, 0) * COALESCE(ibc_anatel, 0)) / NULLIF(SUM(CASE WHEN ibc_anatel IS NOT NULL THEN pop_2022 ELSE 0 END), 0) AS ibc_anatel_pond,
		       SUM(COALESCE(domicilios_resp_mulher, 0)) / NULLIF(SUM(COALESCE(domicilios_2022, 0)), 0) * 100.0 AS pct_dom_resp_mulher,
		       COUNT(DISTINCT rede_imediata) AS n_redes_imediatas,
		       COUNT(DISTINCT gerencia_regional_de_educacao) AS n_gres,
		       COUNT(DISTINCT regiao_de_saude) AS n_geres
		FROM v_painel_redes_mun
		WHERE ibge6_clean IN (%s)
	`, inClause), args...)
	if err != nil || len(aggRows) == 0 {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Erro ao agregar recorte"})
		return
	}

	// Retenção hospitalar SUS real calculada a partir dos fluxos OD SIH 2025 (zero n.d.)
	argsDouble := append(append([]interface{}{}, args...), args...)
	retRows, _ := queryRowsToMaps(fmt.Sprintf(`
		SELECT
			ROUND(COALESCE(SUM(CASE WHEN ibge6_dest IN (%s) THEN n_internacoes ELSE 0 END) * 100.0 / NULLIF(SUM(n_internacoes), 0), 0.0), 1) AS retencao_total_pct,
			ROUND(COALESCE(SUM(CASE WHEN complexidade = 'media' AND ibge6_dest IN (%s) THEN n_internacoes ELSE 0 END) * 100.0 / NULLIF(SUM(CASE WHEN complexidade = 'media' THEN n_internacoes ELSE 0 END), 0), 0.0), 1) AS retencao_media_pct,
			ROUND(COALESCE(SUM(CASE WHEN complexidade = 'alta' AND ibge6_dest IN (%s) THEN n_internacoes ELSE 0 END) * 100.0 / NULLIF(SUM(CASE WHEN complexidade = 'alta' THEN n_internacoes ELSE 0 END), 0), 0.0), 1) AS retencao_alta_pct,
			ROUND(COALESCE(SUM(CASE WHEN mov_pe = FALSE THEN n_internacoes ELSE 0 END) * 100.0 / NULLIF(SUM(n_internacoes), 0), 0.0), 2) AS evasao_fora_pe_pct
		FROM v_sih_fluxos_od
		WHERE ibge6_orig IN (%s)
	`, inClause, inClause, inClause, inClause), append(argsDouble, argsDouble...)...)
	if len(retRows) > 0 {
		for k, v := range retRows[0] {
			aggRows[0][k] = v
		}
	}

	// Comando corporativo real (Matriz -> Filial CNPJ)
	cnpjRows, _ := queryRowsToMaps(fmt.Sprintf(`
		SELECT
			COALESCE(SUM(CASE WHEN ibge6_orig IN (%s) THEN n_filiais ELSE 0 END), 0) AS filiais_comandadas,
			COALESCE(SUM(CASE WHEN ibge6_dest IN (%s) AND ibge6_orig NOT IN (%s) THEN n_filiais ELSE 0 END), 0) AS filiais_recebidas_fora
		FROM v_eco_matriz_filial
		WHERE ibge6_orig IN (%s) OR ibge6_dest IN (%s)
	`, inClause, inClause, inClause, inClause, inClause), append(append(argsDouble, args...), argsDouble...)...)
	if len(cnpjRows) > 0 {
		for k, v := range cnpjRows[0] {
			aggRows[0][k] = v
		}
	}

	habsRows, _ := queryRowsToMaps(fmt.Sprintf(`
		SELECT h.grupo_hc, COUNT(DISTINCT h.cnes) AS n_hospitais
		FROM v_cnes_habilitacoes h
		JOIN v_cnes_hospitais e ON h.cnes = e.cnes
		WHERE e.ibge6_clean IN (%s)
		GROUP BY h.grupo_hc
		ORDER BY n_hospitais DESC
	`, inClause), args...)

	equipRows, _ := queryRowsToMaps(fmt.Sprintf(`
		SELECT
			SUM(CASE WHEN COALESCE(equipamentos_sus, '') LIKE '%%tomo%%' THEN 1 ELSE 0 END) AS tomo,
			SUM(CASE WHEN COALESCE(equipamentos_sus, '') LIKE '%%rm%%' THEN 1 ELSE 0 END) AS rm,
			SUM(CASE WHEN COALESCE(equipamentos_sus, '') LIKE '%%mamo%%' THEN 1 ELSE 0 END) AS mamo,
			SUM(CASE WHEN COALESCE(equipamentos_sus, '') LIKE '%%hd%%' THEN 1 ELSE 0 END) AS hd,
			SUM(CASE WHEN COALESCE(equipamentos_sus, '') LIKE '%%pet%%' THEN 1 ELSE 0 END) AS pet
		FROM v_cnes_hospitais
		WHERE ibge6_clean IN (%s)
	`, inClause), args...)
	var equipamentos interface{}
	if len(equipRows) > 0 {
		equipamentos = equipRows[0]
	}

	var aderencia []map[string]interface{}
	aderenciaKeyMap := map[string]string{
		"rd":                           "rd",
		"regiao_de_saude":              "saude",
		"gerencia_regional_de_educacao": "gre",
		"regiao_fiscal":                "fiscal",
		"macrorregiao":                 "macro",
		"rede_imediata":                "r18i",
		"rede_regional":                "r18r",
	}
	if ak, ok := aderenciaKeyMap[tipo]; ok {
		aderencia, _ = queryRowsToMaps(`
			SELECT divisao_alvo_key, divisao_alvo_label, divisao_alvo_grupo, n_municipios, pct_municipios_match, pct_populacao_match
			FROM v_redes_aderencia
			WHERE divisao_origem_key = ?
			  AND divisao_alvo_key IN ('r18i', 'r18r', 'rd', 'saude', 'gre', 'fiscal')
			ORDER BY pct_populacao_match DESC
		`, ak)
	}

	var areasCine []map[string]interface{}
	if tipo == "rede_imediata" {
		areasCine, _ = queryRowsToMaps(`
			SELECT area_cine, modalidade, cursos, matriculas, concluintes
			FROM v_edu_sup_areas
			WHERE rede_imediata = ?
			ORDER BY matriculas DESC
			LIMIT 6
		`, valor)
	} else {
		areasCine, _ = queryRowsToMaps(fmt.Sprintf(`
			SELECT a.area_cine, a.modalidade, SUM(a.matriculas) AS matriculas
			FROM v_edu_sup_areas a
			WHERE a.rede_imediata IN (
				SELECT DISTINCT rede_imediata FROM v_painel_redes_mun WHERE ibge6_clean IN (%s) AND rede_imediata IS NOT NULL
			)
			GROUP BY 1, 2
			ORDER BY matriculas DESC
			LIMIT 6
		`, inClause), args...)
	}

	var resumoRede interface{}
	if tipo == "rede_imediata" {
		rr, _ := queryRowsToMaps(`SELECT * FROM v_redes_resumo WHERE rede_nome = ? LIMIT 1`, valor)
		if len(rr) > 0 {
			resumoRede = rr[0]
		}
	}

	// Aderência específica da unidade selecionada frente à Rede Urbana Imediata (REGIC 2018)
	var aderenciaUnidade interface{}
	redesUnidadeRows, _ := queryRowsToMaps(fmt.Sprintf(`
		SELECT rede_imediata,
		       COUNT(*) AS n_muns,
		       SUM(COALESCE(pop_2022, 0)) AS pop_sum
		FROM v_painel_redes_mun
		WHERE ibge6_clean IN (%s)
		  AND rede_imediata IS NOT NULL AND TRIM(rede_imediata) != ''
		GROUP BY rede_imediata
		ORDER BY pop_sum DESC
	`, inClause), args...)
	if len(redesUnidadeRows) > 0 {
		totalPopUnid := 0.0
		totalMunUnid := 0
		for _, ru := range redesUnidadeRows {
			if p, ok := ru["pop_sum"].(float64); ok {
				totalPopUnid += p
			}
			switch nm := ru["n_muns"].(type) {
			case int64:
				totalMunUnid += int(nm)
			case int32:
				totalMunUnid += int(nm)
			}
		}
		modalPop := 0.0
		if p, ok := redesUnidadeRows[0]["pop_sum"].(float64); ok {
			modalPop = p
		}
		modalMun := 0
		switch nm := redesUnidadeRows[0]["n_muns"].(type) {
		case int64:
			modalMun = int(nm)
		case int32:
			modalMun = int(nm)
		}
		pctPopMatch := 0.0
		if totalPopUnid > 0 {
			pctPopMatch = (modalPop / totalPopUnid) * 100.0
		}
		pctMunMatch := 0.0
		if totalMunUnid > 0 {
			pctMunMatch = (float64(modalMun) / float64(totalMunUnid)) * 100.0
		}
		aderenciaUnidade = gin.H{
			"rede_modal":      redesUnidadeRows[0]["rede_imediata"],
			"pct_pop_match":   pctPopMatch,
			"pct_mun_match":   pctMunMatch,
			"n_redes_cruzadas": len(redesUnidadeRows),
		}
	}

	resp := gin.H{
		"tipo":              tipo,
		"valor":             valor,
		"resumo":            aggRows[0],
		"habilitacoes":      habsRows,
		"equipamentos":      equipamentos,
		"aderencia":         aderencia,
		"aderencia_unidade": aderenciaUnidade,
		"areas_cine":        areasCine,
		"resumo_rede":       resumoRede,
	}

	cacheRedesMutex.Lock()
	cacheRedesData[cacheKey] = resp
	cacheRedesMutex.Unlock()

	c.JSON(http.StatusOK, resp)
}

var divisoesLabelsMap = map[string]string{
	"r18i":           "Rede REGIC 2018 · Imediata",
	"r18r":           "Rede REGIC 2018 · Regional",
	"r11":            "Rede 2011 (REGIC 2007) · Imediata",
	"rd":             "Região de Desenvolvimento (RD)",
	"saude":          "Região de Saúde (GERES)",
	"macro":          "Macrorregião de Saúde",
	"gre":            "Gerência Regional de Educação (GRE)",
	"fiscal":         "Região Fiscal",
	"dro":            "Distrito Rodoviário (DRO)",
	"imediata":       "Região Geográfica Imediata (IBGE)",
	"intermediaria":  "Região Geográfica Intermediária (IBGE)",
	"t_comercio_i":   "Temática Imediata · Comércio",
	"t_comercio_r":   "Temática Regional · Comércio",
	"t_saude_bm_i":   "Temática Imediata · Saúde Básica/Média",
	"t_saude_bm_r":   "Temática Regional · Saúde Básica/Média",
	"t_saude_alta_i": "Temática Imediata · Saúde Alta Complex.",
	"t_saude_alta_r": "Temática Regional · Saúde Alta Complex.",
	"t_ensino_i":     "Temática Imediata · Ensino Superior",
	"t_ensino_r":     "Temática Regional · Ensino Superior",
	"t_cultura_i":    "Temática Imediata · Cultura e Esporte",
	"t_cultura_r":    "Temática Regional · Cultura e Esporte",
	"t_aeroporto_i":  "Temática Imediata · Aeroporto",
	"t_aeroporto_r":  "Temática Regional · Aeroporto",
	"t_jornais_i":    "Temática Imediata · Jornais",
	"t_jornais_r":    "Temática Regional · Jornais",
	"t_transporte_i": "Temática Imediata · Transporte Público",
	"t_transporte_r": "Temática Regional · Transporte Público",
}

// GetRedesCompararDivisoes calcula a aderência espacial (Coincide vs. Diverge) entre quaisquer duas divisões das 27 disponíveis.
func GetRedesCompararDivisoes(c *gin.Context) {
	if !redesTablesReady {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Pernambuco em Rede não carregadas"})
		return
	}

	a := strings.TrimSpace(c.DefaultQuery("a", "rd"))
	b := strings.TrimSpace(c.DefaultQuery("b", "r18i"))
	labelA, okA := divisoesLabelsMap[a]
	labelB, okB := divisoesLabelsMap[b]
	if !okA || !okB {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Divisão A ou B inválida"})
		return
	}

	cacheKey := fmt.Sprintf("comp_div|%s|%s", a, b)
	cacheRedesMutex.RLock()
	if cached, ok := cacheRedesData[cacheKey]; ok {
		cacheRedesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRedesMutex.RUnlock()

	q := fmt.Sprintf(`
		SELECT d.ibge7,
		       d.ibge6_clean AS ibge6,
		       d.municipio,
		       CAST(d.%s AS VARCHAR) AS classe_a,
		       CAST(d.%s AS VARCHAR) AS classe_b,
		       COALESCE(p.pop_2022, 0.0) AS pop_2022
		FROM v_redes_divisoes_mun d
		JOIN v_painel_redes_mun p ON d.ibge6_clean = p.ibge6_clean
		WHERE d.%s IS NOT NULL AND TRIM(CAST(d.%s AS VARCHAR)) != ''
		  AND d.%s IS NOT NULL AND TRIM(CAST(d.%s AS VARCHAR)) != ''
		ORDER BY d.municipio ASC
	`, a, b, a, a, b, b)

	rows, err := queryRowsToMaps(q)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Soma pop_2022 por (classe_a, classe_b) para achar a classe modal b*(a)
	popAB := make(map[string]map[string]float64)
	for _, r := range rows {
		ca, _ := r["classe_a"].(string)
		cb, _ := r["classe_b"].(string)
		pop := 0.0
		if pf, ok := r["pop_2022"].(float64); ok {
			pop = pf
		}
		if popAB[ca] == nil {
			popAB[ca] = make(map[string]float64)
		}
		popAB[ca][cb] += pop
	}

	modalB := make(map[string]string, len(popAB))
	for ca, mp := range popAB {
		bestB := ""
		bestPop := -1.0
		for cb, p := range mp {
			if p > bestPop {
				bestPop = p
				bestB = cb
			}
		}
		modalB[ca] = bestB
	}

	type unidAgg struct {
		unidade      string
		classeModalB string
		nMuns        int
		nCoincide    int
		popTotal     float64
		popCoincide  float64
		classesB     map[string]bool
	}
	unidsMap := make(map[string]*unidAgg)
	totalPop := 0.0
	totalPopCoincide := 0.0
	totalMun := len(rows)
	totalMunCoincide := 0

	munsOut := make([]map[string]interface{}, 0, len(rows))
	for _, r := range rows {
		ca, _ := r["classe_a"].(string)
		cb, _ := r["classe_b"].(string)
		pop := 0.0
		if pf, ok := r["pop_2022"].(float64); ok {
			pop = pf
		}
		mb := modalB[ca]
		coincide := (cb == mb)

		totalPop += pop
		if coincide {
			totalPopCoincide += pop
			totalMunCoincide++
		}

		u := unidsMap[ca]
		if u == nil {
			u = &unidAgg{
				unidade:      ca,
				classeModalB: mb,
				classesB:     make(map[string]bool),
			}
			unidsMap[ca] = u
		}
		u.nMuns++
		u.popTotal += pop
		u.classesB[cb] = true
		if coincide {
			u.nCoincide++
			u.popCoincide += pop
		}

		munsOut = append(munsOut, map[string]interface{}{
			"ibge7":          r["ibge7"],
			"ibge6":          r["ibge6"],
			"municipio":      r["municipio"],
			"classe_a":       ca,
			"classe_b":       cb,
			"classe_modal_b": mb,
			"coincide":       coincide,
			"pop_2022":       pop,
		})
	}

	unidades := make([]map[string]interface{}, 0, len(unidsMap))
	nCortadas := 0
	for _, u := range unidsMap {
		pctPop := 0.0
		if u.popTotal > 0 {
			pctPop = (u.popCoincide / u.popTotal) * 100.0
		}
		pctMun := 0.0
		if u.nMuns > 0 {
			pctMun = (float64(u.nCoincide) / float64(u.nMuns)) * 100.0
		}
		if len(u.classesB) > 1 {
			nCortadas++
		}
		unidades = append(unidades, map[string]interface{}{
			"unidade":        u.unidade,
			"classe_modal_b": u.classeModalB,
			"n_muns":         u.nMuns,
			"n_coincide":     u.nCoincide,
			"pop_total":      u.popTotal,
			"pop_coincide":   u.popCoincide,
			"pct_pop":        pctPop,
			"pct_mun":        pctMun,
			"n_classes_b":    len(u.classesB),
		})
	}

	// Ordenar da menor para a maior aderência populacional (igual ao painel CONDEPE/FIDEM)
	for i := 0; i < len(unidades); i++ {
		for j := i + 1; j < len(unidades); j++ {
			pi, _ := unidades[i]["pct_pop"].(float64)
			pj, _ := unidades[j]["pct_pop"].(float64)
			if pj < pi {
				unidades[i], unidades[j] = unidades[j], unidades[i]
			}
		}
	}

	pctPopGeral := 0.0
	if totalPop > 0 {
		pctPopGeral = (totalPopCoincide / totalPop) * 100.0
	}
	pctMunGeral := 0.0
	if totalMun > 0 {
		pctMunGeral = (float64(totalMunCoincide) / float64(totalMun)) * 100.0
	}

	leitura := fmt.Sprintf("%.1f%% da população estadual (%d de %d municípios) coincide entre %s e a classe predominante de %s.",
		pctPopGeral, totalMunCoincide, totalMun, labelA, labelB)
	if len(unidades) > 0 {
		menor := unidades[0]
		mNome, _ := menor["unidade"].(string)
		mPct, _ := menor["pct_pop"].(float64)
		mN, _ := menor["n_classes_b"].(int)
		if mPct < 99.9 {
			leitura += fmt.Sprintf(" A menor aderência ocorre em %s (%.1f%% da população; atravessa %d classes de %s).", mNome, mPct, mN, labelB)
		}
	}

	resp := gin.H{
		"a":          a,
		"b":          b,
		"label_a":    labelA,
		"label_b":    labelB,
		"leitura":    leitura,
		"kpis": gin.H{
			"pct_pop_coincide":    pctPopGeral,
			"pct_mun_coincide":    pctMunGeral,
			"n_muns_coincide":     totalMunCoincide,
			"total_muns":          totalMun,
			"n_unidades_cortadas": nCortadas,
			"total_unidades_a":    len(unidades),
		},
		"unidades":   unidades,
		"municipios": munsOut,
	}

	cacheRedesMutex.Lock()
	cacheRedesData[cacheKey] = resp
	cacheRedesMutex.Unlock()

	c.JSON(http.StatusOK, resp)
}

// GetRedesFichaRede retorna a ficha completa de uma Rede Urbana Imediata (evolução 2011->2018, alcance temático, equipamentos e Cine/OCDE).
func GetRedesFichaRede(c *gin.Context) {
	if !redesTablesReady {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Bases de Pernambuco em Rede não carregadas"})
		return
	}
	rede := strings.TrimSpace(c.DefaultQuery("rede", "Caruaru"))
	if rede == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "parâmetro rede obrigatório"})
		return
	}

	cacheKey := "ficha_rede|" + rede
	cacheRedesMutex.RLock()
	if cached, ok := cacheRedesData[cacheKey]; ok {
		cacheRedesMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheRedesMutex.RUnlock()

	resumoRows, _ := queryRowsToMaps(`
		SELECT p.*,
		       r.rede_id, r.cidade_polo, r.nucleo_ibge7, r.hierarquia_2018, r.hierarquia_2007,
		       r.n_membros_2018, r.n_membros_2011, r.km_medio_rede,
		       a.pop_50km, a.pop_100km, a.pop_150km
		FROM v_painel_redes_imediata p
		LEFT JOIN v_redes_resumo r ON p.rede_imediata = r.rede_nome
		LEFT JOIN v_redes_alcance a ON LOWER(TRIM(SPLIT_PART(SPLIT_PART(a.centro_urbano, ' (', 1), '–', 1))) = LOWER(TRIM(p.rede_imediata))
		WHERE p.rede_imediata = ?
		LIMIT 1
	`, rede)
	var resumo interface{}
	if len(resumoRows) > 0 {
		resumo = resumoRows[0]
	}

	municipios, _ := queryRowsToMaps(`
		SELECT ibge7, ibge6_clean AS ibge6, municipio, hierarquia_2018, rede_imediata, rede_2011,
		       pop_2022, dist_centro_3_mais_km, isolado_60km, bypass_centro_3_mais,
		       leitos_sus, leitos_uti_sus, leitos_sus_por_mil, taxa_icsap_10k,
		       saude_m_tempo_med_min, saude_a_tempo_med_min,
		       mat_pres_por_10k_hab, ibc_anatel,
		       CASE
		         WHEN rede_imediata = ? AND rede_2011 = ? THEN 'Permaneceu'
		         WHEN rede_imediata = ? AND (rede_2011 IS NULL OR rede_2011 != ?) THEN 'Entrou'
		         ELSE 'Saiu'
		       END AS status_2011_2018
		FROM v_painel_redes_mun
		WHERE rede_imediata = ? OR rede_2011 = ?
		ORDER BY CASE
		         WHEN rede_imediata = ? AND rede_2011 = ? THEN 1
		         WHEN rede_imediata = ? THEN 2
		         ELSE 3
		       END, pop_2022 DESC
	`, rede, rede, rede, rede, rede, rede, rede, rede, rede)

	alcanceTematico, _ := queryRowsToMaps(`
		SELECT t.tema,
		       COUNT(*) AS total_membros,
		       SUM(CASE WHEN LOWER(TRIM(SPLIT_PART(t.destino_tema, ' (', 1))) = LOWER(TRIM(?)) OR t.rede_reg_tema = ? THEN 1 ELSE 0 END) AS atendidos_pela_rede
		FROM v_redes_tematicas t
		JOIN v_painel_redes_mun m ON t.ibge6_clean = m.ibge6_clean
		WHERE m.rede_imediata = ?
		GROUP BY t.tema
		ORDER BY atendidos_pela_rede DESC
	`, rede, rede, rede)

	areasCine, _ := queryRowsToMaps(`
		SELECT area_cine, modalidade, cursos, matriculas, concluintes
		FROM v_edu_sup_areas
		WHERE rede_imediata = ?
		ORDER BY matriculas DESC
		LIMIT 8
	`, rede)

	equipRows, _ := queryRowsToMaps(`
		SELECT
			SUM(CASE WHEN COALESCE(e.equipamentos_sus, '') LIKE '%tomo%' THEN 1 ELSE 0 END) AS tomo,
			SUM(CASE WHEN COALESCE(e.equipamentos_sus, '') LIKE '%rm%' THEN 1 ELSE 0 END) AS rm,
			SUM(CASE WHEN COALESCE(e.equipamentos_sus, '') LIKE '%mamo%' THEN 1 ELSE 0 END) AS mamo,
			SUM(CASE WHEN COALESCE(e.equipamentos_sus, '') LIKE '%hd%' THEN 1 ELSE 0 END) AS hd,
			SUM(CASE WHEN COALESCE(e.equipamentos_sus, '') LIKE '%pet%' THEN 1 ELSE 0 END) AS pet
		FROM v_cnes_hospitais e
		JOIN v_painel_redes_mun m ON e.ibge6_clean = m.ibge6_clean
		WHERE m.rede_imediata = ?
	`, rede)
	var equipamentos interface{}
	if len(equipRows) > 0 {
		equipamentos = equipRows[0]
	}

	habsRows, _ := queryRowsToMaps(`
		SELECT h.grupo_hc, COUNT(DISTINCT h.cnes) AS n_hospitais
		FROM v_cnes_habilitacoes h
		JOIN v_cnes_hospitais e ON h.cnes = e.cnes
		JOIN v_painel_redes_mun m ON e.ibge6_clean = m.ibge6_clean
		WHERE m.rede_imediata = ?
		GROUP BY h.grupo_hc
		ORDER BY n_hospitais DESC
	`, rede)

	campiIES, _ := queryRowsToMaps(`
		SELECT c.co_ies, c.no_ies, c.sg_ies, c.rede, c.tipo_unidade, c.municipio,
		       c.cursos_presenciais, c.matriculas_presenciais, c.precisao_geo
		FROM v_edu_ies_campus c
		JOIN v_painel_redes_mun m ON c.ibge6_clean = m.ibge6_clean
		WHERE m.rede_imediata = ?
		ORDER BY COALESCE(c.matriculas_presenciais, 0) DESC
		LIMIT 20
	`, rede)

	resp := gin.H{
		"rede":             rede,
		"resumo":           resumo,
		"municipios":       municipios,
		"alcance_tematico": alcanceTematico,
		"areas_cine":       areasCine,
		"equipamentos":     equipamentos,
		"habilitacoes":     habsRows,
		"campi_ies":        campiIES,
	}

	cacheRedesMutex.Lock()
	cacheRedesData[cacheKey] = resp
	cacheRedesMutex.Unlock()

	c.JSON(http.StatusOK, resp)
}
