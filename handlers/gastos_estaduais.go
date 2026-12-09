package handlers

import (
	"database/sql"
	"fmt"
	"log"
	"math"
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
	cacheGastosMutex   sync.RWMutex
	cacheGastosFiltros gin.H
	cacheGastosData    = make(map[string]gin.H)
)

// ModalidadeOption descreve uma modalidade de aplicação de despesa e-Fisco.
type ModalidadeOption struct {
	Codigo    string `json:"codigo"`
	Nome      string `json:"nome"`
	Descricao string `json:"descricao"`
}

// FonteOption descreve uma fonte de recurso disponível na base analítica.
type FonteOption struct {
	Codigo string `json:"codigo"`
	Nome   string `json:"nome"`
}

var modalidadesEfisco = []ModalidadeOption{
	{Codigo: "40", Nome: "Transf. a Municípios", Descricao: "Modalidade 40 — Transferências a Municípios"},
	{Codigo: "41", Nome: "Transf. a Municípios (Fundo a Fundo)", Descricao: "Modalidade 41 — Transferências a Municípios à Conta de Recursos Fundo a Fundo"},
	{Codigo: "50", Nome: "Inst. Privadas s/ Fins Lucr.", Descricao: "Modalidade 50 — Transferências a Instituições Privadas sem Fins Lucrativos"},
	{Codigo: "70", Nome: "Consórcios Públicos", Descricao: "Modalidade 70 — Transferências a Consórcios Públicos (consolidado 70 a 76)"},
	{Codigo: "90", Nome: "Aplicações Diretas", Descricao: "Modalidade 90 — Aplicações Diretas"},
}

// resolveEfiscoParquetPath resolve o caminho do arquivo Parquet respeitando AURORA_PARQUET_DIR e fallback relativo.
func resolveEfiscoParquetPath(filename string) (string, bool) {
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

// InitEfiscoData carrega o Star Schema e-Fisco no DuckDB (bridge e dimensão em RAM; liquidação como VIEW com pushdown).
func InitEfiscoData(db *sql.DB) {
	if db == nil {
		return
	}

	ResetGastosEstaduaisCache()

	if path, ok := resolveEfiscoParquetPath("efisco_bridge_convenio_credor.parquet"); !ok {
		log.Printf("⚠️ [Gastos Estaduais] Parquet não encontrado: %s", path)
	} else {
		q := fmt.Sprintf(`
			CREATE OR REPLACE TABLE v_efisco_bridge AS
			SELECT
				CAST(chave_convenio AS VARCHAR) AS chave_convenio,
				TRY_CAST(ano AS INTEGER) AS ano_clean,
				CAST(gpoacao_cd AS VARCHAR) AS gpoacao_cd,
				CAST(gposubacao_cd AS VARCHAR) AS gposubacao_cd,
				TRIM(CAST(modalidade_despesa_cod AS VARCHAR)) AS mod_clean,
				TRY_CAST(id_credor AS INTEGER) AS id_credor,
				TRIM(CAST(nu_documento_credor AS VARCHAR)) AS nu_documento_credor,
				COALESCE(TRY_CAST(is_credor_municipal AS BOOLEAN), FALSE) AS is_credor_municipal,
				SUBSTR(TRIM(CAST(cod_ibge_municipio_repasse AS VARCHAR)), 1, 6) AS ibge6_repasse,
				TRIM(CAST(municipio_repasse AS VARCHAR)) AS municipio_repasse,
				COALESCE(TRY_CAST(valor_liquido_le_2 AS DOUBLE), 0.0) AS val_clean
			FROM read_parquet('%s')
		`, path)
		if _, err := db.Exec(q); err != nil {
			log.Printf("⚠️ [Gastos Estaduais] Erro ao carregar v_efisco_bridge: %v", err)
		} else {
			_, _ = db.Exec("CREATE INDEX IF NOT EXISTS idx_efisco_bridge_ano_mod ON v_efisco_bridge (ano_clean, mod_clean)")
			_, _ = db.Exec("CREATE INDEX IF NOT EXISTS idx_efisco_bridge_credor ON v_efisco_bridge (id_credor)")
			_, _ = db.Exec("CREATE INDEX IF NOT EXISTS idx_efisco_bridge_ibge6 ON v_efisco_bridge (ibge6_repasse)")
			log.Println("✅ Tabela v_efisco_bridge carregada com sucesso.")
		}
	}

	if path, ok := resolveEfiscoParquetPath("efisco_dim_credor_convenios.parquet"); !ok {
		log.Printf("⚠️ [Gastos Estaduais] Parquet não encontrado: %s", path)
	} else {
		q := fmt.Sprintf(`
			CREATE OR REPLACE TABLE v_efisco_dim_credor AS
			SELECT
				TRY_CAST(id_credor AS INTEGER) AS id_credor,
				TRIM(CAST(nu_documento_credor AS VARCHAR)) AS nu_documento_credor,
				TRIM(CAST(pessoa_nm_razao_social AS VARCHAR)) AS pessoa_nm_razao_social,
				SUBSTR(TRIM(CAST(cod_ibge_credor AS VARCHAR)), 1, 6) AS ibge6_credor,
				TRIM(CAST(municipio_credor AS VARCHAR)) AS municipio_credor,
				UPPER(TRIM(CAST(uf_credor AS VARCHAR))) AS uf_credor_clean,
				TRIM(CAST(codigo_natureza_juridica AS VARCHAR)) AS codigo_natureza_juridica,
				TRIM(CAST(natureza_juridica AS VARCHAR)) AS natureza_juridica,
				COALESCE(TRY_CAST(is_credor_municipal AS BOOLEAN), FALSE) AS is_credor_municipal,
				SUBSTR(TRIM(CAST(cod_ibge_municipio_repasse AS VARCHAR)), 1, 6) AS ibge6_repasse,
				TRIM(CAST(municipio_repasse AS VARCHAR)) AS municipio_repasse,
				UPPER(TRIM(CAST(uf_repasse AS VARCHAR))) AS uf_repasse_clean
			FROM read_parquet('%s')
		`, path)
		if _, err := db.Exec(q); err != nil {
			log.Printf("⚠️ [Gastos Estaduais] Erro ao carregar v_efisco_dim_credor: %v", err)
		} else {
			_, _ = db.Exec("CREATE INDEX IF NOT EXISTS idx_efisco_dim_id ON v_efisco_dim_credor (id_credor)")
			_, _ = db.Exec("CREATE INDEX IF NOT EXISTS idx_efisco_dim_uf ON v_efisco_dim_credor (uf_credor_clean)")
			log.Println("✅ Tabela v_efisco_dim_credor carregada com sucesso.")
		}
	}

	if path, ok := resolveEfiscoParquetPath("efisco_liquidacao_convenios.parquet"); !ok {
		log.Printf("⚠️ [Gastos Estaduais] Parquet não encontrado: %s", path)
	} else {
		q := fmt.Sprintf(`
			CREATE OR REPLACE VIEW v_efisco_liquidacao AS
			SELECT
				*,
				TRY_CAST(ano AS INTEGER) AS ano_clean,
				TRIM(CAST(modalidade_despesa_cod AS VARCHAR)) AS mod_clean,
				COALESCE(TRY_CAST(valor_liquido_le_2 AS DOUBLE), 0.0) AS val_clean
			FROM read_parquet('%s')
		`, path)
		if _, err := db.Exec(q); err != nil {
			log.Printf("⚠️ [Gastos Estaduais] Erro ao criar view v_efisco_liquidacao: %v", err)
		} else {
			log.Println("✅ View v_efisco_liquidacao criada com sucesso.")
		}
	}
}

// ResetGastosEstaduaisCache limpa o cache em memória de Gastos Estaduais.
func ResetGastosEstaduaisCache() {
	cacheGastosMutex.Lock()
	defer cacheGastosMutex.Unlock()
	cacheGastosFiltros = nil
	cacheGastosData = make(map[string]gin.H)
}

func efiscoTabelaExiste(nome string) bool {
	if DuckDB == nil {
		return false
	}
	var cnt int
	err := DuckDB.QueryRow(
		"SELECT COUNT(*) FROM information_schema.tables WHERE table_name = ?",
		nome,
	).Scan(&cnt)
	return err == nil && cnt > 0
}

// GetGastosEstaduaisFiltros retorna os anos, modalidades, UGs e fontes disponíveis para a aba Gastos Estaduais.
func GetGastosEstaduaisFiltros(c *gin.Context) {
	cacheGastosMutex.RLock()
	if cacheGastosFiltros != nil {
		res := cacheGastosFiltros
		cacheGastosMutex.RUnlock()
		c.JSON(http.StatusOK, res)
		return
	}
	cacheGastosMutex.RUnlock()

	if !efiscoTabelaExiste("v_efisco_bridge") || !efiscoTabelaExiste("v_efisco_dim_credor") {
		c.JSON(http.StatusOK, gin.H{
			"disponivel":  false,
			"anos":        []int{},
			"ano_padrao":  0,
			"modalidades": modalidadesEfisco,
			"ugs":         []string{},
			"fontes":      []FonteOption{},
			"mensagem":    "Bases e-Fisco (efisco_bridge_convenio_credor.parquet e efisco_dim_credor_convenios.parquet) não carregadas.",
		})
		return
	}

	var anos []int
	rowsAnos, err := DuckDB.Query("SELECT DISTINCT ano_clean FROM v_efisco_bridge WHERE ano_clean IS NOT NULL ORDER BY ano_clean DESC")
	if err == nil {
		defer rowsAnos.Close()
		for rowsAnos.Next() {
			var a int
			if err := rowsAnos.Scan(&a); err == nil {
				anos = append(anos, a)
			}
		}
	}

	anoPadrao := 0
	if len(anos) > 0 {
		anoPadrao = anos[0]
	}

	ugs := []string{}
	fontes := []FonteOption{}
	if efiscoTabelaExiste("v_efisco_liquidacao") {
		rowsUG, errUG := DuckDB.Query("SELECT DISTINCT TRIM(CAST(sg_ugc AS VARCHAR)) AS ug FROM v_efisco_liquidacao WHERE sg_ugc IS NOT NULL AND TRIM(CAST(sg_ugc AS VARCHAR)) != '' ORDER BY ug ASC")
		if errUG == nil {
			defer rowsUG.Close()
			for rowsUG.Next() {
				var ug string
				if err := rowsUG.Scan(&ug); err == nil && ug != "" {
					ugs = append(ugs, ug)
				}
			}
		}

		rowsFontes, errF := DuckDB.Query(`
			SELECT
				TRIM(CAST(fonterecur_cd AS VARCHAR)) AS codigo,
				ANY_VALUE(TRIM(CAST(fonterecur_nm AS VARCHAR))) AS nome
			FROM v_efisco_liquidacao
			WHERE fonterecur_cd IS NOT NULL AND TRIM(CAST(fonterecur_cd AS VARCHAR)) != ''
			GROUP BY 1
			ORDER BY 1 ASC
		`)
		if errF == nil {
			defer rowsFontes.Close()
			for rowsFontes.Next() {
				var cod, nome sql.NullString
				if err := rowsFontes.Scan(&cod, &nome); err == nil && cod.Valid && cod.String != "" {
					fontes = append(fontes, FonteOption{
						Codigo: cod.String,
						Nome:   nome.String,
					})
				}
			}
		}
	}

	res := gin.H{
		"disponivel":  true,
		"anos":        anos,
		"ano_padrao":  anoPadrao,
		"modalidades": modalidadesEfisco,
		"ugs":         ugs,
		"fontes":      fontes,
	}

	cacheGastosMutex.Lock()
	cacheGastosFiltros = res
	cacheGastosMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// GastosEstaduaisRequest define os filtros comuns dos endpoints de Gastos Estaduais.
type GastosEstaduaisRequest struct {
	Ano        int    `json:"ano"`
	Modalidade string `json:"modalidade"`
	SGUGC      string `json:"sg_ugc"`
	Fonte      string `json:"fonte"`
	Busca      string `json:"busca"`
	Limite     int    `json:"limite"`
	Offset     int    `json:"offset"`
}

// ModalidadeResumo representa o consolidado por modalidade de aplicação.
type ModalidadeResumo struct {
	Codigo         string  `json:"codigo"`
	Nome           string  `json:"nome"`
	Descricao      string  `json:"descricao"`
	QtdSubacoes    int64   `json:"qtd_subacoes"`
	ValorLiquidado float64 `json:"valor_liquidado"`
	QtdCredores    int64   `json:"qtd_credores"`
	TicketMedio    float64 `json:"ticket_medio"`
	PctValor       float64 `json:"pct_valor"`
	PctSubacoes    float64 `json:"pct_subacoes"`
}

// SerieTemporalPonto representa um ponto anual ou mensal por modalidade.
type SerieTemporalPonto struct {
	Periodo        string  `json:"periodo"`
	Modalidade     string  `json:"modalidade"`
	QtdSubacoes    int64   `json:"qtd_subacoes"`
	ValorLiquidado float64 `json:"valor_liquidado"`
}

// FonteMacroResumo representa um macro-grupo de fonte da Modalidade 90.
type FonteMacroResumo struct {
	Grupo          string  `json:"grupo"`
	Label          string  `json:"label"`
	QtdSubacoes    int64   `json:"qtd_subacoes"`
	ValorLiquidado float64 `json:"valor_liquidado"`
	PctSubacoes    float64 `json:"pct_subacoes"`
	PctValor       float64 `json:"pct_valor"`
}

// FonteDetalheItem representa uma fonte individual na abertura detalhada.
type FonteDetalheItem struct {
	Codigo         string  `json:"codigo"`
	Nome           string  `json:"nome"`
	QtdSubacoes    int64   `json:"qtd_subacoes"`
	ValorLiquidado float64 `json:"valor_liquidado"`
	PctValor       float64 `json:"pct_valor"`
}

func parseGastosEstaduaisRequest(c *gin.Context) GastosEstaduaisRequest {
	var req GastosEstaduaisRequest
	if c.Request.Method == http.MethodPost {
		_ = c.ShouldBindJSON(&req)
	}
	if req.Ano == 0 {
		if a := strings.TrimSpace(c.Query("ano")); a != "" {
			if parsed, err := strconv.Atoi(a); err == nil {
				req.Ano = parsed
			}
		}
	}
	if req.Modalidade == "" {
		req.Modalidade = strings.TrimSpace(c.Query("modalidade"))
	} else {
		req.Modalidade = strings.TrimSpace(req.Modalidade)
	}
	if req.SGUGC == "" {
		req.SGUGC = strings.TrimSpace(c.Query("sg_ugc"))
	} else {
		req.SGUGC = strings.TrimSpace(req.SGUGC)
	}
	if req.Fonte == "" {
		req.Fonte = strings.TrimSpace(c.Query("fonte"))
	} else {
		req.Fonte = strings.TrimSpace(req.Fonte)
	}
	if strings.EqualFold(req.Modalidade, "todas") || strings.EqualFold(req.Modalidade, "all") {
		req.Modalidade = ""
	}
	if strings.EqualFold(req.SGUGC, "todas") || strings.EqualFold(req.SGUGC, "all") {
		req.SGUGC = ""
	}
	if strings.EqualFold(req.Fonte, "todas") || strings.EqualFold(req.Fonte, "all") {
		req.Fonte = ""
	}
	return req
}

func resolverAnoPadraoEfisco() int {
	if !efiscoTabelaExiste("v_efisco_bridge") {
		return 0
	}
	var ano sql.NullInt64
	err := DuckDB.QueryRow("SELECT MAX(ano_clean) FROM v_efisco_bridge WHERE ano_clean IS NOT NULL").Scan(&ano)
	if err == nil && ano.Valid {
		return int(ano.Int64)
	}
	return 0
}

func buildEfiscoWhere(req GastosEstaduaisRequest, alias string, includeMod bool, includeLiq bool) (string, []interface{}) {
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	var conds []string
	var args []interface{}

	if req.Ano > 0 {
		conds = append(conds, prefix+"ano_clean = ?")
		args = append(args, req.Ano)
	}
	if includeMod && req.Modalidade != "" {
		conds = append(conds, prefix+"mod_clean = ?")
		args = append(args, req.Modalidade)
	}
	if includeLiq {
		if req.SGUGC != "" {
			conds = append(conds, "TRIM(CAST("+prefix+"sg_ugc AS VARCHAR)) = ?")
			args = append(args, req.SGUGC)
		}
		if req.Fonte != "" {
			conds = append(conds, "TRIM(CAST("+prefix+"fonterecur_cd AS VARCHAR)) = ?")
			args = append(args, req.Fonte)
		}
	}

	if len(conds) == 0 {
		return "1=1", args
	}
	return strings.Join(conds, " AND "), args
}

func calcVarPct(atual, anterior float64) float64 {
	if anterior <= 0 {
		return 0
	}
	return math.Round(((atual-anterior)/anterior)*10000) / 100
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}

// PostGastosEstaduaisResumo retorna KPIs macro, quebra por modalidade, emendas, fontes da Mod. 90 e séries anual/mensal.
func PostGastosEstaduaisResumo(c *gin.Context) {
	if !efiscoTabelaExiste("v_efisco_bridge") {
		c.JSON(http.StatusOK, gin.H{"disponivel": false, "erro": "Base e-Fisco não carregada."})
		return
	}

	req := parseGastosEstaduaisRequest(c)
	if req.Ano == 0 {
		req.Ano = resolverAnoPadraoEfisco()
	}

	cacheKey := fmt.Sprintf("resumo|%d|%s|%s|%s", req.Ano, req.Modalidade, req.SGUGC, req.Fonte)
	cacheGastosMutex.RLock()
	if cached, ok := cacheGastosData[cacheKey]; ok {
		cacheGastosMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheGastosMutex.RUnlock()

	useLiq := (req.SGUGC != "" || req.Fonte != "") && efiscoTabelaExiste("v_efisco_liquidacao")

	// 1. KPIs Globais (evita N:N usando v_efisco_bridge quando sem filtro de UG/Fonte)
	var totalValor float64
	var totalSubacoes, totalCredores, totalMunicipios int64
	var antValor float64
	var antSubacoes int64

	if !useLiq {
		whereSQL, args := buildEfiscoWhere(req, "b", true, false)
		qKPI := fmt.Sprintf(`
			SELECT
				COALESCE(SUM(b.val_clean), 0),
				COUNT(DISTINCT b.chave_convenio),
				COUNT(DISTINCT b.id_credor),
				COUNT(DISTINCT CASE WHEN b.is_credor_municipal AND b.ibge6_repasse IS NOT NULL AND b.ibge6_repasse != '' THEN b.ibge6_repasse END)
			FROM v_efisco_bridge b
			WHERE %s
		`, whereSQL)
		_ = DuckDB.QueryRow(qKPI, args...).Scan(&totalValor, &totalSubacoes, &totalCredores, &totalMunicipios)

		if req.Ano > 0 {
			reqAnt := req
			reqAnt.Ano = req.Ano - 1
			whereAnt, argsAnt := buildEfiscoWhere(reqAnt, "b", true, false)
			qAnt := fmt.Sprintf(`
				SELECT COALESCE(SUM(b.val_clean), 0), COUNT(DISTINCT b.chave_convenio)
				FROM v_efisco_bridge b
				WHERE %s
			`, whereAnt)
			_ = DuckDB.QueryRow(qAnt, argsAnt...).Scan(&antValor, &antSubacoes)
		}
	} else {
		whereSQL, args := buildEfiscoWhere(req, "l", true, true)
		qKPI := fmt.Sprintf(`
			SELECT
				COALESCE(SUM(l.val_clean), 0),
				COUNT(DISTINCT l.chave_convenio),
				COUNT(DISTINCT NULLIF(TRIM(CAST(l.nu_documento_credor AS VARCHAR)), ''))
			FROM v_efisco_liquidacao l
			WHERE %s
		`, whereSQL)
		_ = DuckDB.QueryRow(qKPI, args...).Scan(&totalValor, &totalSubacoes, &totalCredores)

		// Municípios alcançados via join com dimensão de credor por documento quando filtrado por UG/Fonte
		qMun := fmt.Sprintf(`
			SELECT COUNT(DISTINCT d.ibge6_repasse)
			FROM v_efisco_liquidacao l
			INNER JOIN v_efisco_dim_credor d
				ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s AND d.is_credor_municipal AND d.ibge6_repasse IS NOT NULL AND d.ibge6_repasse != ''
		`, whereSQL)
		_ = DuckDB.QueryRow(qMun, args...).Scan(&totalMunicipios)

		if req.Ano > 0 {
			reqAnt := req
			reqAnt.Ano = req.Ano - 1
			whereAnt, argsAnt := buildEfiscoWhere(reqAnt, "l", true, true)
			qAnt := fmt.Sprintf(`
				SELECT COALESCE(SUM(l.val_clean), 0), COUNT(DISTINCT l.chave_convenio)
				FROM v_efisco_liquidacao l
				WHERE %s
			`, whereAnt)
			_ = DuckDB.QueryRow(qAnt, argsAnt...).Scan(&antValor, &antSubacoes)
		}
	}

	// 2. Quebra por Modalidade (sempre calcula todas as 5 no universo filtrado, exceto se modalidade específica estiver filtrada, ainda assim retorna mapa completo para os cards)
	modStats := make(map[string]ModalidadeResumo)
	for _, m := range modalidadesEfisco {
		modStats[m.Codigo] = ModalidadeResumo{
			Codigo:    m.Codigo,
			Nome:      m.Nome,
			Descricao: m.Descricao,
		}
	}

	var somaModsValor float64
	var somaModsSub int64
	if !useLiq {
		whereMod, argsMod := buildEfiscoWhere(req, "b", false, false)
		qMod := fmt.Sprintf(`
			SELECT
				b.mod_clean,
				COUNT(DISTINCT b.chave_convenio) AS qtd_sub,
				COALESCE(SUM(b.val_clean), 0) AS valor,
				COUNT(DISTINCT b.id_credor) AS qtd_cred
			FROM v_efisco_bridge b
			WHERE %s
			GROUP BY b.mod_clean
		`, whereMod)
		rows, err := DuckDB.Query(qMod, argsMod...)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var cod string
				var sub, cred int64
				var val float64
				if err := rows.Scan(&cod, &sub, &val, &cred); err == nil {
					if st, ok := modStats[cod]; ok {
						st.QtdSubacoes = sub
						st.ValorLiquidado = round2(val)
						st.QtdCredores = cred
						if sub > 0 {
							st.TicketMedio = round2(val / float64(sub))
						}
						modStats[cod] = st
					}
					somaModsValor += val
					somaModsSub += sub
				}
			}
		}
	} else {
		whereMod, argsMod := buildEfiscoWhere(req, "l", false, true)
		qMod := fmt.Sprintf(`
			SELECT
				l.mod_clean,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				COALESCE(SUM(l.val_clean), 0) AS valor,
				COUNT(DISTINCT NULLIF(TRIM(CAST(l.nu_documento_credor AS VARCHAR)), '')) AS qtd_cred
			FROM v_efisco_liquidacao l
			WHERE %s
			GROUP BY l.mod_clean
		`, whereMod)
		rows, err := DuckDB.Query(qMod, argsMod...)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var cod string
				var sub, cred int64
				var val float64
				if err := rows.Scan(&cod, &sub, &val, &cred); err == nil {
					if st, ok := modStats[cod]; ok {
						st.QtdSubacoes = sub
						st.ValorLiquidado = round2(val)
						st.QtdCredores = cred
						if sub > 0 {
							st.TicketMedio = round2(val / float64(sub))
						}
						modStats[cod] = st
					}
					somaModsValor += val
					somaModsSub += sub
				}
			}
		}
	}

	modalidadesResp := make([]ModalidadeResumo, 0, len(modalidadesEfisco))
	var transfValor float64
	var transfSub, transfCred int64
	for _, m := range modalidadesEfisco {
		st := modStats[m.Codigo]
		if somaModsValor > 0 {
			st.PctValor = round2((st.ValorLiquidado / somaModsValor) * 100)
		}
		if somaModsSub > 0 {
			st.PctSubacoes = round2((float64(st.QtdSubacoes) / float64(somaModsSub)) * 100)
		}
		modalidadesResp = append(modalidadesResp, st)
		if m.Codigo != "90" {
			transfValor += st.ValorLiquidado
			transfSub += st.QtdSubacoes
			transfCred += st.QtdCredores
		}
	}

	// 3. Participação das Emendas Parlamentares (Modalidades 40, 41, 50 e 70) e Fontes Mod. 90 via v_efisco_liquidacao
	var emendasResp gin.H
	var mod90FontesResp gin.H
	var serieAnual []SerieTemporalPonto
	var serieMensal []SerieTemporalPonto

	if efiscoTabelaExiste("v_efisco_liquidacao") {
		whereLiqNoMod, argsLiqNoMod := buildEfiscoWhere(req, "l", false, true)
		qEmendas := fmt.Sprintf(`
			SELECT
				l.mod_clean,
				COUNT(DISTINCT l.chave_convenio) AS univ_sub,
				COALESCE(SUM(l.val_clean), 0) AS univ_val,
				COUNT(DISTINCT CASE WHEN LOWER(CAST(l.gposubcad_nm AS VARCHAR)) LIKE '%%emenda%%' THEN l.chave_convenio END) AS em_sub,
				COALESCE(SUM(CASE WHEN LOWER(CAST(l.gposubcad_nm AS VARCHAR)) LIKE '%%emenda%%' THEN l.val_clean ELSE 0 END), 0) AS em_val
			FROM v_efisco_liquidacao l
			WHERE %s AND l.mod_clean IN ('40', '41', '50', '70')
			GROUP BY l.mod_clean
			ORDER BY l.mod_clean
		`, whereLiqNoMod)

		var univSubTot, emSubTot int64
		var univValTot, emValTot float64
		emPorMod := []gin.H{}
		rowsEm, errEm := DuckDB.Query(qEmendas, argsLiqNoMod...)
		if errEm == nil {
			defer rowsEm.Close()
			for rowsEm.Next() {
				var mod string
				var uSub, eSub int64
				var uVal, eVal float64
				if err := rowsEm.Scan(&mod, &uSub, &uVal, &eSub, &eVal); err == nil {
					univSubTot += uSub
					univValTot += uVal
					emSubTot += eSub
					emValTot += eVal
					pctSub := 0.0
					if uSub > 0 {
						pctSub = round2((float64(eSub) / float64(uSub)) * 100)
					}
					emPorMod = append(emPorMod, gin.H{
						"modalidade":   mod,
						"univ_sub":     uSub,
						"emenda_sub":   eSub,
						"emenda_valor": round2(eVal),
						"pct_subacoes": pctSub,
					})
				}
			}
		}

		emPctSub := 0.0
		if univSubTot > 0 {
			emPctSub = round2((float64(emSubTot) / float64(univSubTot)) * 100)
		}
		emPctVal := 0.0
		if univValTot > 0 {
			emPctVal = round2((emValTot / univValTot) * 100)
		}
		emendasResp = gin.H{
			"subacoes_emendas":   emSubTot,
			"universo_subacoes":  univSubTot,
			"valor_emendas":      round2(emValTot),
			"universo_valor":     round2(univValTot),
			"pct_subacoes":       emPctSub,
			"pct_valor":          emPctVal,
			"por_modalidade":     emPorMod,
		}

		// Macro-fontes da Modalidade 90
		qMod90 := fmt.Sprintf(`
			SELECT
				CASE
					WHEN TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0754%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%crédito%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%credito%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%cef%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%bird%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%bid%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%bndes%%'
					THEN 'captacao'
					WHEN TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0600%%'
						OR TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0601%%'
						OR TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0602%%'
						OR TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0540%%'
						OR TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0541%%'
						OR TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0544%%'
						OR TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0109%%'
						OR TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0144%%'
						OR TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0700%%'
						OR TRIM(CAST(l.fonterecur_cd AS VARCHAR)) LIKE '0701%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%união%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%uniao%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%sus%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%fundeb%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%fnde%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%convênio%%'
						OR LOWER(CAST(l.fonterecur_nm AS VARCHAR)) LIKE '%%convenio%%'
					THEN 'transferencias_uniao'
					ELSE 'tesouro'
				END AS grupo,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				COALESCE(SUM(l.val_clean), 0) AS valor
			FROM v_efisco_liquidacao l
			WHERE %s AND l.mod_clean = '90'
			GROUP BY 1
		`, whereLiqNoMod)

		grupoLabels := map[string]string{
			"captacao":             "Captação de Recursos (Operações de Crédito)",
			"transferencias_uniao": "Transferências da União & Vinculadas",
			"tesouro":              "Tesouro Estadual & Outras Fontes",
		}
		grupoMap := map[string]FonteMacroResumo{
			"captacao":             {Grupo: "captacao", Label: grupoLabels["captacao"]},
			"transferencias_uniao": {Grupo: "transferencias_uniao", Label: grupoLabels["transferencias_uniao"]},
			"tesouro":              {Grupo: "tesouro", Label: grupoLabels["tesouro"]},
		}
		var m90TotSub int64
		var m90TotVal float64
		rowsM90, errM90 := DuckDB.Query(qMod90, argsLiqNoMod...)
		if errM90 == nil {
			defer rowsM90.Close()
			for rowsM90.Next() {
				var grp string
				var sub int64
				var val float64
				if err := rowsM90.Scan(&grp, &sub, &val); err == nil {
					item := grupoMap[grp]
					item.QtdSubacoes = sub
					item.ValorLiquidado = round2(val)
					grupoMap[grp] = item
					m90TotSub += sub
					m90TotVal += val
				}
			}
		}
		gruposOrd := make([]FonteMacroResumo, 0, 3)
		for _, k := range []string{"captacao", "transferencias_uniao", "tesouro"} {
			it := grupoMap[k]
			if m90TotSub > 0 {
				it.PctSubacoes = round2((float64(it.QtdSubacoes) / float64(m90TotSub)) * 100)
			}
			if m90TotVal > 0 {
				it.PctValor = round2((it.ValorLiquidado / m90TotVal) * 100)
			}
			gruposOrd = append(gruposOrd, it)
		}

		// Top 8 fontes da Mod. 90 para o <details>
		topFontes := []FonteDetalheItem{}
		qTopF := fmt.Sprintf(`
			SELECT
				TRIM(CAST(l.fonterecur_cd AS VARCHAR)) AS cod,
				ANY_VALUE(TRIM(CAST(l.fonterecur_nm AS VARCHAR))) AS nome,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				COALESCE(SUM(l.val_clean), 0) AS valor
			FROM v_efisco_liquidacao l
			WHERE %s AND l.mod_clean = '90'
			GROUP BY 1
			ORDER BY valor DESC
			LIMIT 8
		`, whereLiqNoMod)
		rowsTopF, errTopF := DuckDB.Query(qTopF, argsLiqNoMod...)
		if errTopF == nil {
			defer rowsTopF.Close()
			for rowsTopF.Next() {
				var cod, nome sql.NullString
				var sub int64
				var val float64
				if err := rowsTopF.Scan(&cod, &nome, &sub, &val); err == nil {
					pct := 0.0
					if m90TotVal > 0 {
						pct = round2((val / m90TotVal) * 100)
					}
					topFontes = append(topFontes, FonteDetalheItem{
						Codigo:         cod.String,
						Nome:           nome.String,
						QtdSubacoes:    sub,
						ValorLiquidado: round2(val),
						PctValor:       pct,
					})
				}
			}
		}

		mod90FontesResp = gin.H{
			"total_subacoes": m90TotSub,
			"total_valor":    round2(m90TotVal),
			"grupos":         gruposOrd,
			"top_fontes":     topFontes,
		}

		// Série Mensal do ano selecionado
		if req.Ano > 0 {
			whereMensal, argsMensal := buildEfiscoWhere(req, "l", false, true)
			qMensal := fmt.Sprintf(`
				SELECT
					LPAD(TRIM(CAST(l.mes_liquidacao AS VARCHAR)), 2, '0') AS mes,
					l.mod_clean,
					COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
					COALESCE(SUM(l.val_clean), 0) AS valor
				FROM v_efisco_liquidacao l
				WHERE %s AND l.mes_liquidacao IS NOT NULL AND TRIM(CAST(l.mes_liquidacao AS VARCHAR)) != ''
				GROUP BY 1, 2
				ORDER BY 1 ASC, 2 ASC
			`, whereMensal)
			rowsMen, errMen := DuckDB.Query(qMensal, argsMensal...)
			if errMen == nil {
				defer rowsMen.Close()
				for rowsMen.Next() {
					var mes, mod string
					var sub int64
					var val float64
					if err := rowsMen.Scan(&mes, &mod, &sub, &val); err == nil {
						serieMensal = append(serieMensal, SerieTemporalPonto{
							Periodo:        mes,
							Modalidade:     mod,
							QtdSubacoes:    sub,
							ValorLiquidado: round2(val),
						})
					}
				}
			}
		}
	}

	// 4. Série Histórica Anual (todos os anos, sem duplicação N:N)
	reqSemAno := req
	reqSemAno.Ano = 0
	if !useLiq {
		whereAnual, argsAnual := buildEfiscoWhere(reqSemAno, "b", false, false)
		qAnual := fmt.Sprintf(`
			SELECT
				CAST(b.ano_clean AS VARCHAR) AS ano_str,
				b.mod_clean,
				COUNT(DISTINCT b.chave_convenio) AS qtd_sub,
				COALESCE(SUM(b.val_clean), 0) AS valor
			FROM v_efisco_bridge b
			WHERE %s AND b.ano_clean IS NOT NULL
			GROUP BY 1, 2
			ORDER BY 1 ASC, 2 ASC
		`, whereAnual)
		rowsAn, errAn := DuckDB.Query(qAnual, argsAnual...)
		if errAn == nil {
			defer rowsAn.Close()
			for rowsAn.Next() {
				var anoStr, mod string
				var sub int64
				var val float64
				if err := rowsAn.Scan(&anoStr, &mod, &sub, &val); err == nil {
					serieAnual = append(serieAnual, SerieTemporalPonto{
						Periodo:        anoStr,
						Modalidade:     mod,
						QtdSubacoes:    sub,
						ValorLiquidado: round2(val),
					})
				}
			}
		}
	} else {
		whereAnual, argsAnual := buildEfiscoWhere(reqSemAno, "l", false, true)
		qAnual := fmt.Sprintf(`
			SELECT
				CAST(l.ano_clean AS VARCHAR) AS ano_str,
				l.mod_clean,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				COALESCE(SUM(l.val_clean), 0) AS valor
			FROM v_efisco_liquidacao l
			WHERE %s AND l.ano_clean IS NOT NULL
			GROUP BY 1, 2
			ORDER BY 1 ASC, 2 ASC
		`, whereAnual)
		rowsAn, errAn := DuckDB.Query(qAnual, argsAnual...)
		if errAn == nil {
			defer rowsAn.Close()
			for rowsAn.Next() {
				var anoStr, mod string
				var sub int64
				var val float64
				if err := rowsAn.Scan(&anoStr, &mod, &sub, &val); err == nil {
					serieAnual = append(serieAnual, SerieTemporalPonto{
						Periodo:        anoStr,
						Modalidade:     mod,
						QtdSubacoes:    sub,
						ValorLiquidado: round2(val),
					})
				}
			}
		}
	}

	// Ordenar modalidades por código para consistência
	sort.SliceStable(modalidadesResp, func(i, j int) bool {
		return modalidadesResp[i].Codigo < modalidadesResp[j].Codigo
	})

	pctTransf := 0.0
	if somaModsValor > 0 {
		pctTransf = round2((transfValor / somaModsValor) * 100)
	}

	res := gin.H{
		"disponivel": true,
		"filtros": gin.H{
			"ano":        req.Ano,
			"modalidade": req.Modalidade,
			"sg_ugc":     req.SGUGC,
			"fonte":      req.Fonte,
		},
		"kpis": gin.H{
			"valor_total":          round2(totalValor),
			"valor_anterior":       round2(antValor),
			"var_valor_pct":        calcVarPct(totalValor, antValor),
			"qtd_subacoes":         totalSubacoes,
			"subacoes_anterior":    antSubacoes,
			"var_subacoes_pct":     calcVarPct(float64(totalSubacoes), float64(antSubacoes)),
			"qtd_credores":         totalCredores,
			"qtd_municipios":       totalMunicipios,
			"consolidado_transf":   gin.H{
				"valor_liquidado": round2(transfValor),
				"qtd_subacoes":    transfSub,
				"qtd_credores":    transfCred,
				"pct_valor":       pctTransf,
			},
		},
		"modalidades":  modalidadesResp,
		"emendas":      emendasResp,
		"mod90_fontes": mod90FontesResp,
		"serie_anual":  serieAnual,
		"serie_mensal": serieMensal,
	}

	cacheGastosMutex.Lock()
	cacheGastosData[cacheKey] = res
	cacheGastosMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// MunicipioMapaItem representa um município no mapa coroplético de repasses municipais.
type MunicipioMapaItem struct {
	IBGE6          string             `json:"ibge6"`
	Municipio      string             `json:"municipio"`
	ValorTotal     float64            `json:"valor_total"`
	QtdSubacoes    int64              `json:"qtd_subacoes"`
	QtdCredores    int64              `json:"qtd_credores"`
	PorModalidade  map[string]float64 `json:"por_modalidade"`
	TopEntes       []EnteResumoSimples `json:"top_entes"`
}

// EnteResumoSimples representa um resumo curto de ente para tooltip do mapa.
type EnteResumoSimples struct {
	RazaoSocial    string  `json:"razao_social"`
	Categoria      string  `json:"categoria"`
	ValorLiquidado float64 `json:"valor_liquidado"`
}

// CredorMunicipalDetalhe representa cada credor (Prefeitura, Fundo, Autarquia) dentro de um município.
type CredorMunicipalDetalhe struct {
	IDCredor         int64    `json:"id_credor"`
	CNPJ             string   `json:"cnpj"`
	RazaoSocial      string   `json:"razao_social"`
	CodigoNatureza   string   `json:"codigo_natureza_juridica"`
	NaturezaJuridica string   `json:"natureza_juridica"`
	CategoriaEnte    string   `json:"categoria_ente"`
	QtdSubacoes      int64    `json:"qtd_subacoes"`
	ValorLiquidado   float64  `json:"valor_liquidado"`
	PctMunicipio     float64  `json:"pct_municipio"`
	Modalidades      []string `json:"modalidades"`
}

// SedeCredorUFItem representa o consolidado por UF de sede do credor.
type SedeCredorUFItem struct {
	UF             string  `json:"uf"`
	Origem         string  `json:"origem"`
	QtdCredores    int64   `json:"qtd_credores"`
	QtdSubacoes    int64   `json:"qtd_subacoes"`
	ValorLiquidado float64 `json:"valor_liquidado"`
	PctValor       float64 `json:"pct_valor"`
}

// SedeCredorTopItem representa um credor ou município de destaque no bloco Sede do Credor.
type SedeCredorTopItem struct {
	Nome           string  `json:"nome"`
	Municipio      string  `json:"municipio"`
	UF             string  `json:"uf"`
	QtdSubacoes    int64   `json:"qtd_subacoes"`
	ValorLiquidado float64 `json:"valor_liquidado"`
}

// DetalhamentoItem representa uma linha da tabela analítica de liquidações.
type DetalhamentoItem struct {
	ChaveConvenio  string  `json:"chave_convenio"`
	Ano            int     `json:"ano"`
	Mes            string  `json:"mes_liquidacao"`
	SGUGC          string  `json:"sg_ugc"`
	Acao           string  `json:"gpoacaocad_nm"`
	Subacao        string  `json:"gposubcad_nm"`
	Modalidade     string  `json:"modalidade_despesa_cod"`
	FonteCodigo    string  `json:"fonterecur_cd"`
	FonteNome      string  `json:"fonterecur_nm"`
	CNPJ           string  `json:"nu_documento_credor"`
	Credor         string  `json:"pessoa_nm_razao_social"`
	UFCredor       string  `json:"uf_credor"`
	ValorLiquidado float64 `json:"valor_liquidado"`
}

func classificarEnteMunicipal(razaoSocial, codNatJur, natJur string) string {
	rs := strings.ToUpper(strings.TrimSpace(razaoSocial))
	nj := strings.ToUpper(strings.TrimSpace(natJur))
	cod := strings.TrimSpace(codNatJur)

	if strings.Contains(rs, "FUNDO") || strings.Contains(nj, "FUNDO") || cod == "1333" {
		return "Fundos Municipais"
	}
	if cod == "1120" || cod == "1155" || strings.Contains(nj, "AUTARQUIA") || strings.Contains(nj, "FUNDA") || strings.Contains(rs, "AUTARQUIA") {
		return "Autarquias e Fundações"
	}
	if cod == "1066" || strings.Contains(nj, "LEGISLATIVO") || strings.Contains(rs, "CAMARA MUNICIPAL") || strings.Contains(rs, "CÂMARA MUNICIPAL") {
		return "Legislativo Municipal"
	}
	if cod == "1244" || cod == "1031" || strings.Contains(rs, "PREFEITURA") || strings.Contains(rs, "MUNICIPIO") || strings.Contains(rs, "MUNICÍPIO") {
		return "Prefeitura / Executivo"
	}
	return "Outros Entes Municipais"
}

// PostGastosEstaduaisMapa retorna os totais municipais para o mapa coroplético (is_credor_municipal = TRUE).
func PostGastosEstaduaisMapa(c *gin.Context) {
	if !efiscoTabelaExiste("v_efisco_bridge") || !efiscoTabelaExiste("v_efisco_dim_credor") {
		c.JSON(http.StatusOK, gin.H{"disponivel": false, "municipios": []MunicipioMapaItem{}})
		return
	}

	req := parseGastosEstaduaisRequest(c)
	if req.Ano == 0 {
		req.Ano = resolverAnoPadraoEfisco()
	}

	cacheKey := fmt.Sprintf("mapa|%d|%s|%s|%s", req.Ano, req.Modalidade, req.SGUGC, req.Fonte)
	cacheGastosMutex.RLock()
	if cached, ok := cacheGastosData[cacheKey]; ok {
		cacheGastosMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheGastosMutex.RUnlock()

	useLiq := (req.SGUGC != "" || req.Fonte != "") && efiscoTabelaExiste("v_efisco_liquidacao")

	munMap := make(map[string]*MunicipioMapaItem)
	getOrCreateMun := func(ibge6, nome string) *MunicipioMapaItem {
		it, ok := munMap[ibge6]
		if !ok {
			it = &MunicipioMapaItem{
				IBGE6:         ibge6,
				Municipio:     nome,
				PorModalidade: map[string]float64{"40": 0, "41": 0, "50": 0, "70": 0, "90": 0},
				TopEntes:      []EnteResumoSimples{},
			}
			munMap[ibge6] = it
		}
		if it.Municipio == "" && nome != "" {
			it.Municipio = nome
		}
		return it
	}

	if !useLiq {
		whereSQL, args := buildEfiscoWhere(req, "b", true, false)

		// 1. Totais por município
		qTot := fmt.Sprintf(`
			SELECT
				b.ibge6_repasse,
				ANY_VALUE(NULLIF(b.municipio_repasse, '')) AS mun,
				COALESCE(SUM(b.val_clean), 0) AS valor,
				COUNT(DISTINCT b.chave_convenio) AS qtd_sub,
				COUNT(DISTINCT b.id_credor) AS qtd_cred
			FROM v_efisco_bridge b
			WHERE %s AND b.is_credor_municipal AND b.ibge6_repasse IS NOT NULL AND b.ibge6_repasse != ''
			GROUP BY b.ibge6_repasse
		`, whereSQL)
		rows, err := DuckDB.Query(qTot, args...)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var ibge6 string
				var mun sql.NullString
				var val float64
				var sub, cred int64
				if err := rows.Scan(&ibge6, &mun, &val, &sub, &cred); err == nil {
					it := getOrCreateMun(ibge6, mun.String)
					it.ValorTotal = round2(val)
					it.QtdSubacoes = sub
					it.QtdCredores = cred
				}
			}
		}

		// 2. Quebra por modalidade para tooltip
		qMod := fmt.Sprintf(`
			SELECT
				b.ibge6_repasse,
				b.mod_clean,
				COALESCE(SUM(b.val_clean), 0) AS valor
			FROM v_efisco_bridge b
			WHERE %s AND b.is_credor_municipal AND b.ibge6_repasse IS NOT NULL AND b.ibge6_repasse != ''
			GROUP BY 1, 2
		`, whereSQL)
		rowsMod, errMod := DuckDB.Query(qMod, args...)
		if errMod == nil {
			defer rowsMod.Close()
			for rowsMod.Next() {
				var ibge6, mod string
				var val float64
				if err := rowsMod.Scan(&ibge6, &mod, &val); err == nil {
					if it, ok := munMap[ibge6]; ok {
						it.PorModalidade[mod] = round2(val)
					}
				}
			}
		}

		// 3. Top 3 entes por município para tooltip
		qTop := fmt.Sprintf(`
			WITH agg AS (
				SELECT
					b.ibge6_repasse,
					b.id_credor,
					COALESCE(d.pessoa_nm_razao_social, b.nu_documento_credor) AS razao,
					COALESCE(d.codigo_natureza_juridica, '') AS cod_nj,
					COALESCE(d.natureza_juridica, '') AS nj,
					COALESCE(SUM(b.val_clean), 0) AS valor
				FROM v_efisco_bridge b
				LEFT JOIN v_efisco_dim_credor d ON b.id_credor = d.id_credor
				WHERE %s AND b.is_credor_municipal AND b.ibge6_repasse IS NOT NULL AND b.ibge6_repasse != ''
				GROUP BY 1, 2, 3, 4, 5
			),
			ranked AS (
				SELECT *, ROW_NUMBER() OVER (PARTITION BY ibge6_repasse ORDER BY valor DESC) AS rn
				FROM agg
			)
			SELECT ibge6_repasse, razao, cod_nj, nj, valor
			FROM ranked
			WHERE rn <= 3
			ORDER BY ibge6_repasse, valor DESC
		`, whereSQL)
		rowsTop, errTop := DuckDB.Query(qTop, args...)
		if errTop == nil {
			defer rowsTop.Close()
			for rowsTop.Next() {
				var ibge6, razao, codNJ, nj string
				var val float64
				if err := rowsTop.Scan(&ibge6, &razao, &codNJ, &nj, &val); err == nil {
					if it, ok := munMap[ibge6]; ok {
						it.TopEntes = append(it.TopEntes, EnteResumoSimples{
							RazaoSocial:    razao,
							Categoria:      classificarEnteMunicipal(razao, codNJ, nj),
							ValorLiquidado: round2(val),
						})
					}
				}
			}
		}
	} else {
		whereSQL, args := buildEfiscoWhere(req, "l", true, true)
		dimDedupCTE := `
			WITH dim_doc AS (
				SELECT
					nu_documento_credor,
					ANY_VALUE(id_credor) AS id_credor,
					ANY_VALUE(pessoa_nm_razao_social) AS pessoa_nm_razao_social,
					ANY_VALUE(codigo_natureza_juridica) AS codigo_natureza_juridica,
					ANY_VALUE(natureza_juridica) AS natureza_juridica,
					BOOL_OR(is_credor_municipal) AS is_credor_municipal,
					ANY_VALUE(ibge6_repasse) AS ibge6_repasse,
					ANY_VALUE(municipio_repasse) AS municipio_repasse
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			)
		`
		qTot := dimDedupCTE + fmt.Sprintf(`
			SELECT
				d.ibge6_repasse,
				ANY_VALUE(NULLIF(d.municipio_repasse, '')) AS mun,
				COALESCE(SUM(l.val_clean), 0) AS valor,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				COUNT(DISTINCT d.id_credor) AS qtd_cred
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s AND d.is_credor_municipal AND d.ibge6_repasse IS NOT NULL AND d.ibge6_repasse != ''
			GROUP BY d.ibge6_repasse
		`, whereSQL)
		rows, err := DuckDB.Query(qTot, args...)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var ibge6 string
				var mun sql.NullString
				var val float64
				var sub, cred int64
				if err := rows.Scan(&ibge6, &mun, &val, &sub, &cred); err == nil {
					it := getOrCreateMun(ibge6, mun.String)
					it.ValorTotal = round2(val)
					it.QtdSubacoes = sub
					it.QtdCredores = cred
				}
			}
		}

		qMod := dimDedupCTE + fmt.Sprintf(`
			SELECT
				d.ibge6_repasse,
				l.mod_clean,
				COALESCE(SUM(l.val_clean), 0) AS valor
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s AND d.is_credor_municipal AND d.ibge6_repasse IS NOT NULL AND d.ibge6_repasse != ''
			GROUP BY 1, 2
		`, whereSQL)
		rowsMod, errMod := DuckDB.Query(qMod, args...)
		if errMod == nil {
			defer rowsMod.Close()
			for rowsMod.Next() {
				var ibge6, mod string
				var val float64
				if err := rowsMod.Scan(&ibge6, &mod, &val); err == nil {
					if it, ok := munMap[ibge6]; ok {
						it.PorModalidade[mod] = round2(val)
					}
				}
			}
		}
	}

	municipios := make([]MunicipioMapaItem, 0, len(munMap))
	var totalValorMapa float64
	var maxValorMun float64
	for _, it := range munMap {
		municipios = append(municipios, *it)
		totalValorMapa += it.ValorTotal
		if it.ValorTotal > maxValorMun {
			maxValorMun = it.ValorTotal
		}
	}
	sort.Slice(municipios, func(i, j int) bool {
		return municipios[i].ValorTotal > municipios[j].ValorTotal
	})

	res := gin.H{
		"disponivel": true,
		"municipios": municipios,
		"totais_mapa": gin.H{
			"qtd_municipios": len(municipios),
			"valor_total":    round2(totalValorMapa),
			"max_valor":      round2(maxValorMun),
		},
	}

	cacheGastosMutex.Lock()
	cacheGastosData[cacheKey] = res
	cacheGastosMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// GetGastosEstaduaisMunicipio retorna o detalhamento de um município (quebra por modalidade + Prefeitura vs. Fundos/Autarquias).
func GetGastosEstaduaisMunicipio(c *gin.Context) {
	if !efiscoTabelaExiste("v_efisco_bridge") || !efiscoTabelaExiste("v_efisco_dim_credor") {
		c.JSON(http.StatusOK, gin.H{"disponivel": false})
		return
	}

	ibge6 := strings.TrimSpace(c.Param("ibge6"))
	if len(ibge6) > 6 {
		ibge6 = ibge6[:6]
	}
	if ibge6 == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Código IBGE6 inválido"})
		return
	}

	req := parseGastosEstaduaisRequest(c)
	if req.Ano == 0 {
		req.Ano = resolverAnoPadraoEfisco()
	}

	cacheKey := fmt.Sprintf("mun|%s|%d|%s|%s|%s", ibge6, req.Ano, req.Modalidade, req.SGUGC, req.Fonte)
	cacheGastosMutex.RLock()
	if cached, ok := cacheGastosData[cacheKey]; ok {
		cacheGastosMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheGastosMutex.RUnlock()

	useLiq := (req.SGUGC != "" || req.Fonte != "") && efiscoTabelaExiste("v_efisco_liquidacao")

	var nomeMun string
	var totalValor float64
	var totalSubacoes int64
	porMod := []gin.H{}
	credores := []CredorMunicipalDetalhe{}

	if !useLiq {
		whereSQL, args := buildEfiscoWhere(req, "b", true, false)
		argsMun := append(append([]interface{}{}, args...), ibge6)

		qMod := fmt.Sprintf(`
			SELECT
				b.mod_clean,
				COALESCE(SUM(b.val_clean), 0) AS valor,
				COUNT(DISTINCT b.chave_convenio) AS qtd_sub,
				ANY_VALUE(NULLIF(b.municipio_repasse, '')) AS mun
			FROM v_efisco_bridge b
			WHERE %s AND b.is_credor_municipal AND b.ibge6_repasse = ?
			GROUP BY b.mod_clean
			ORDER BY valor DESC
		`, whereSQL)
		rowsMod, errMod := DuckDB.Query(qMod, argsMun...)
		if errMod == nil {
			defer rowsMod.Close()
			for rowsMod.Next() {
				var mod string
				var val float64
				var sub int64
				var mun sql.NullString
				if err := rowsMod.Scan(&mod, &val, &sub, &mun); err == nil {
					if nomeMun == "" && mun.String != "" {
						nomeMun = mun.String
					}
					totalValor += val
					porMod = append(porMod, gin.H{
						"modalidade":      mod,
						"valor_liquidado": round2(val),
						"qtd_subacoes":    sub,
					})
				}
			}
		}

		qSubTot := fmt.Sprintf(`
			SELECT COUNT(DISTINCT b.chave_convenio)
			FROM v_efisco_bridge b
			WHERE %s AND b.is_credor_municipal AND b.ibge6_repasse = ?
		`, whereSQL)
		_ = DuckDB.QueryRow(qSubTot, argsMun...).Scan(&totalSubacoes)

		qCred := fmt.Sprintf(`
			SELECT
				b.id_credor,
				ANY_VALUE(COALESCE(d.nu_documento_credor, b.nu_documento_credor)) AS cnpj,
				ANY_VALUE(COALESCE(d.pessoa_nm_razao_social, b.nu_documento_credor)) AS razao,
				ANY_VALUE(COALESCE(d.codigo_natureza_juridica, '')) AS cod_nj,
				ANY_VALUE(COALESCE(d.natureza_juridica, '')) AS nj,
				COUNT(DISTINCT b.chave_convenio) AS qtd_sub,
				COALESCE(SUM(b.val_clean), 0) AS valor,
				STRING_AGG(DISTINCT b.mod_clean, ',') AS mods
			FROM v_efisco_bridge b
			LEFT JOIN v_efisco_dim_credor d ON b.id_credor = d.id_credor
			WHERE %s AND b.is_credor_municipal AND b.ibge6_repasse = ?
			GROUP BY b.id_credor
			ORDER BY valor DESC
		`, whereSQL)
		rowsCred, errCred := DuckDB.Query(qCred, argsMun...)
		if errCred == nil {
			defer rowsCred.Close()
			for rowsCred.Next() {
				var idCred, sub int64
				var cnpj, razao, codNJ, nj, modsStr sql.NullString
				var val float64
				if err := rowsCred.Scan(&idCred, &cnpj, &razao, &codNJ, &nj, &sub, &val, &modsStr); err == nil {
					pct := 0.0
					if totalValor > 0 {
						pct = round2((val / totalValor) * 100)
					}
					var mods []string
					if modsStr.String != "" {
						mods = strings.Split(modsStr.String, ",")
						sort.Strings(mods)
					}
					credores = append(credores, CredorMunicipalDetalhe{
						IDCredor:         idCred,
						CNPJ:             cnpj.String,
						RazaoSocial:      razao.String,
						CodigoNatureza:   codNJ.String,
						NaturezaJuridica: nj.String,
						CategoriaEnte:    classificarEnteMunicipal(razao.String, codNJ.String, nj.String),
						QtdSubacoes:      sub,
						ValorLiquidado:   round2(val),
						PctMunicipio:     pct,
						Modalidades:      mods,
					})
				}
			}
		}
	} else {
		whereSQL, args := buildEfiscoWhere(req, "l", true, true)
		argsMun := append(append([]interface{}{}, args...), ibge6)
		dimDedupCTE := `
			WITH dim_doc AS (
				SELECT
					nu_documento_credor,
					ANY_VALUE(id_credor) AS id_credor,
					ANY_VALUE(pessoa_nm_razao_social) AS pessoa_nm_razao_social,
					ANY_VALUE(codigo_natureza_juridica) AS codigo_natureza_juridica,
					ANY_VALUE(natureza_juridica) AS natureza_juridica,
					BOOL_OR(is_credor_municipal) AS is_credor_municipal,
					ANY_VALUE(ibge6_repasse) AS ibge6_repasse,
					ANY_VALUE(municipio_repasse) AS municipio_repasse
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			)
		`
		qMod := dimDedupCTE + fmt.Sprintf(`
			SELECT
				l.mod_clean,
				COALESCE(SUM(l.val_clean), 0) AS valor,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				ANY_VALUE(NULLIF(d.municipio_repasse, '')) AS mun
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s AND d.is_credor_municipal AND d.ibge6_repasse = ?
			GROUP BY l.mod_clean
			ORDER BY valor DESC
		`, whereSQL)
		rowsMod, errMod := DuckDB.Query(qMod, argsMun...)
		if errMod == nil {
			defer rowsMod.Close()
			for rowsMod.Next() {
				var mod string
				var val float64
				var sub int64
				var mun sql.NullString
				if err := rowsMod.Scan(&mod, &val, &sub, &mun); err == nil {
					if nomeMun == "" && mun.String != "" {
						nomeMun = mun.String
					}
					totalValor += val
					porMod = append(porMod, gin.H{
						"modalidade":      mod,
						"valor_liquidado": round2(val),
						"qtd_subacoes":    sub,
					})
				}
			}
		}

		qCred := dimDedupCTE + fmt.Sprintf(`
			SELECT
				d.id_credor,
				d.nu_documento_credor AS cnpj,
				ANY_VALUE(d.pessoa_nm_razao_social) AS razao,
				ANY_VALUE(COALESCE(d.codigo_natureza_juridica, '')) AS cod_nj,
				ANY_VALUE(COALESCE(d.natureza_juridica, '')) AS nj,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				COALESCE(SUM(l.val_clean), 0) AS valor,
				STRING_AGG(DISTINCT l.mod_clean, ',') AS mods
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s AND d.is_credor_municipal AND d.ibge6_repasse = ?
			GROUP BY d.id_credor, d.nu_documento_credor
			ORDER BY valor DESC
		`, whereSQL)
		rowsCred, errCred := DuckDB.Query(qCred, argsMun...)
		if errCred == nil {
			defer rowsCred.Close()
			for rowsCred.Next() {
				var idCred, sub int64
				var cnpj, razao, codNJ, nj, modsStr sql.NullString
				var val float64
				if err := rowsCred.Scan(&idCred, &cnpj, &razao, &codNJ, &nj, &sub, &val, &modsStr); err == nil {
					pct := 0.0
					if totalValor > 0 {
						pct = round2((val / totalValor) * 100)
					}
					var mods []string
					if modsStr.String != "" {
						mods = strings.Split(modsStr.String, ",")
						sort.Strings(mods)
					}
					credores = append(credores, CredorMunicipalDetalhe{
						IDCredor:         idCred,
						CNPJ:             cnpj.String,
						RazaoSocial:      razao.String,
						CodigoNatureza:   codNJ.String,
						NaturezaJuridica: nj.String,
						CategoriaEnte:    classificarEnteMunicipal(razao.String, codNJ.String, nj.String),
						QtdSubacoes:      sub,
						ValorLiquidado:   round2(val),
						PctMunicipio:     pct,
						Modalidades:      mods,
					})
				}
			}
		}
	}

	// Consolidar Prefeitura vs. Fundos vs. Autarquias
	catTot := make(map[string]float64)
	catQtd := make(map[string]int)
	for _, cr := range credores {
		catTot[cr.CategoriaEnte] += cr.ValorLiquidado
		catQtd[cr.CategoriaEnte]++
	}
	resumoCategorias := make([]gin.H, 0, len(catTot))
	for cat, val := range catTot {
		pct := 0.0
		if totalValor > 0 {
			pct = round2((val / totalValor) * 100)
		}
		resumoCategorias = append(resumoCategorias, gin.H{
			"categoria":       cat,
			"qtd_entes":       catQtd[cat],
			"valor_liquidado": round2(val),
			"pct_municipio":   pct,
		})
	}
	sort.Slice(resumoCategorias, func(i, j int) bool {
		return resumoCategorias[i]["valor_liquidado"].(float64) > resumoCategorias[j]["valor_liquidado"].(float64)
	})

	// Adicionar pct_municipio em por_modalidade
	for i := range porMod {
		v := porMod[i]["valor_liquidado"].(float64)
		pct := 0.0
		if totalValor > 0 {
			pct = round2((v / totalValor) * 100)
		}
		porMod[i]["pct_municipio"] = pct
	}

	res := gin.H{
		"disponivel":        true,
		"ibge6":             ibge6,
		"municipio":         nomeMun,
		"valor_total":       round2(totalValor),
		"qtd_subacoes":      totalSubacoes,
		"por_modalidade":    porMod,
		"resumo_categorias": resumoCategorias,
		"credores":          credores,
	}

	cacheGastosMutex.Lock()
	cacheGastosData[cacheKey] = res
	cacheGastosMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// PostGastosEstaduaisSedeCredor retorna a análise de sede dos credores (PE vs. Fora de PE) para 100% dos credores.
func PostGastosEstaduaisSedeCredor(c *gin.Context) {
	if !efiscoTabelaExiste("v_efisco_bridge") || !efiscoTabelaExiste("v_efisco_dim_credor") {
		c.JSON(http.StatusOK, gin.H{"disponivel": false})
		return
	}

	req := parseGastosEstaduaisRequest(c)
	if req.Ano == 0 {
		req.Ano = resolverAnoPadraoEfisco()
	}

	cacheKey := fmt.Sprintf("sede|%d|%s|%s|%s", req.Ano, req.Modalidade, req.SGUGC, req.Fonte)
	cacheGastosMutex.RLock()
	if cached, ok := cacheGastosData[cacheKey]; ok {
		cacheGastosMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheGastosMutex.RUnlock()

	whereSQL, args := buildEfiscoWhere(req, "b", true, false)

	// 1. Consolidado por origem (PE vs Fora de PE vs Sem UF)
	qResumo := fmt.Sprintf(`
		SELECT
			CASE
				WHEN d.uf_credor_clean = 'PE' THEN 'PE'
				WHEN d.uf_credor_clean IS NOT NULL AND d.uf_credor_clean != '' AND d.uf_credor_clean != 'NONE' THEN 'FORA_PE'
				ELSE 'NAO_IDENTIFICADO'
			END AS origem,
			COUNT(DISTINCT b.id_credor) AS qtd_credores,
			COUNT(DISTINCT b.chave_convenio) AS qtd_subacoes,
			COALESCE(SUM(b.val_clean), 0) AS valor
		FROM v_efisco_bridge b
		LEFT JOIN v_efisco_dim_credor d ON b.id_credor = d.id_credor
		WHERE %s
		GROUP BY 1
	`, whereSQL)

	type origStats struct {
		QtdCredores int64
		QtdSubacoes int64
		Valor       float64
	}
	origMap := map[string]origStats{}
	var totalVal float64
	rowsRes, errRes := DuckDB.Query(qResumo, args...)
	if errRes == nil {
		defer rowsRes.Close()
		for rowsRes.Next() {
			var orig string
			var cred, sub int64
			var val float64
			if err := rowsRes.Scan(&orig, &cred, &sub, &val); err == nil {
				origMap[orig] = origStats{QtdCredores: cred, QtdSubacoes: sub, Valor: val}
				totalVal += val
			}
		}
	}

	makeOrigObj := func(key, label string) gin.H {
		st := origMap[key]
		pct := 0.0
		if totalVal > 0 {
			pct = round2((st.Valor / totalVal) * 100)
		}
		return gin.H{
			"origem":          key,
			"label":           label,
			"qtd_credores":    st.QtdCredores,
			"qtd_subacoes":    st.QtdSubacoes,
			"valor_liquidado": round2(st.Valor),
			"pct_valor":       pct,
		}
	}

	// 2. Top UFs (incluindo PE e top fora de PE)
	porUF := []SedeCredorUFItem{}
	qUF := fmt.Sprintf(`
		SELECT
			COALESCE(NULLIF(NULLIF(d.uf_credor_clean, ''), 'NONE'), 'N/I') AS uf,
			COUNT(DISTINCT b.id_credor) AS qtd_cred,
			COUNT(DISTINCT b.chave_convenio) AS qtd_sub,
			COALESCE(SUM(b.val_clean), 0) AS valor
		FROM v_efisco_bridge b
		LEFT JOIN v_efisco_dim_credor d ON b.id_credor = d.id_credor
		WHERE %s
		GROUP BY 1
		ORDER BY valor DESC
		LIMIT 15
	`, whereSQL)
	rowsUF, errUF := DuckDB.Query(qUF, args...)
	if errUF == nil {
		defer rowsUF.Close()
		for rowsUF.Next() {
			var uf string
			var cred, sub int64
			var val float64
			if err := rowsUF.Scan(&uf, &cred, &sub, &val); err == nil {
				orig := "FORA_PE"
				if uf == "PE" {
					orig = "PE"
				} else if uf == "N/I" {
					orig = "NAO_IDENTIFICADO"
				}
				pct := 0.0
				if totalVal > 0 {
					pct = round2((val / totalVal) * 100)
				}
				porUF = append(porUF, SedeCredorUFItem{
					UF:             uf,
					Origem:         orig,
					QtdCredores:    cred,
					QtdSubacoes:    sub,
					ValorLiquidado: round2(val),
					PctValor:       pct,
				})
			}
		}
	}

	// 3. Quebra PE vs Fora por Modalidade
	porModOrigem := []gin.H{}
	qModOrig := fmt.Sprintf(`
		SELECT
			b.mod_clean,
			COALESCE(SUM(CASE WHEN d.uf_credor_clean = 'PE' THEN b.val_clean ELSE 0 END), 0) AS val_pe,
			COALESCE(SUM(CASE WHEN d.uf_credor_clean IS NOT NULL AND d.uf_credor_clean != '' AND d.uf_credor_clean != 'NONE' AND d.uf_credor_clean != 'PE' THEN b.val_clean ELSE 0 END), 0) AS val_fora,
			COALESCE(SUM(CASE WHEN d.uf_credor_clean IS NULL OR d.uf_credor_clean = '' OR d.uf_credor_clean = 'NONE' THEN b.val_clean ELSE 0 END), 0) AS val_ni
		FROM v_efisco_bridge b
		LEFT JOIN v_efisco_dim_credor d ON b.id_credor = d.id_credor
		WHERE %s
		GROUP BY b.mod_clean
		ORDER BY b.mod_clean ASC
	`, whereSQL)
	rowsMO, errMO := DuckDB.Query(qModOrig, args...)
	if errMO == nil {
		defer rowsMO.Close()
		for rowsMO.Next() {
			var mod string
			var vPE, vFora, vNI float64
			if err := rowsMO.Scan(&mod, &vPE, &vFora, &vNI); err == nil {
				porModOrigem = append(porModOrigem, gin.H{
					"modalidade":       mod,
					"valor_pe":         round2(vPE),
					"valor_fora_pe":    round2(vFora),
					"valor_nao_ident":  round2(vNI),
				})
			}
		}
	}

	// 4. Top Municípios sede em PE + Top Credores PE e Fora de PE
	topMunPE := []SedeCredorTopItem{}
	qTopMunPE := fmt.Sprintf(`
		SELECT
			COALESCE(NULLIF(d.municipio_credor, ''), 'Não Informado') AS mun,
			COUNT(DISTINCT b.chave_convenio) AS qtd_sub,
			COALESCE(SUM(b.val_clean), 0) AS valor
		FROM v_efisco_bridge b
		INNER JOIN v_efisco_dim_credor d ON b.id_credor = d.id_credor
		WHERE %s AND d.uf_credor_clean = 'PE'
		GROUP BY 1
		ORDER BY valor DESC
		LIMIT 10
	`, whereSQL)
	rowsMP, errMP := DuckDB.Query(qTopMunPE, args...)
	if errMP == nil {
		defer rowsMP.Close()
		for rowsMP.Next() {
			var mun string
			var sub int64
			var val float64
			if err := rowsMP.Scan(&mun, &sub, &val); err == nil {
				topMunPE = append(topMunPE, SedeCredorTopItem{
					Nome:           mun,
					Municipio:      mun,
					UF:             "PE",
					QtdSubacoes:    sub,
					ValorLiquidado: round2(val),
				})
			}
		}
	}

	fetchTopCredores := func(condUF string) []SedeCredorTopItem {
		out := []SedeCredorTopItem{}
		q := fmt.Sprintf(`
			SELECT
				COALESCE(NULLIF(d.pessoa_nm_razao_social, ''), b.nu_documento_credor) AS nome,
				COALESCE(d.municipio_credor, '') AS mun,
				COALESCE(d.uf_credor_clean, '') AS uf,
				COUNT(DISTINCT b.chave_convenio) AS qtd_sub,
				COALESCE(SUM(b.val_clean), 0) AS valor
			FROM v_efisco_bridge b
			INNER JOIN v_efisco_dim_credor d ON b.id_credor = d.id_credor
			WHERE %s AND %s
			GROUP BY b.id_credor, 1, 2, 3
			ORDER BY valor DESC
			LIMIT 10
		`, whereSQL, condUF)
		rows, err := DuckDB.Query(q, args...)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var nome, mun, uf string
				var sub int64
				var val float64
				if err := rows.Scan(&nome, &mun, &uf, &sub, &val); err == nil {
					out = append(out, SedeCredorTopItem{
						Nome:           nome,
						Municipio:      mun,
						UF:             uf,
						QtdSubacoes:    sub,
						ValorLiquidado: round2(val),
					})
				}
			}
		}
		return out
	}

	res := gin.H{
		"disponivel": true,
		"valor_total": round2(totalVal),
		"resumo_pe_vs_fora": []gin.H{
			makeOrigObj("PE", "Sediados em Pernambuco (PE)"),
			makeOrigObj("FORA_PE", "Sediados Fora de Pernambuco"),
			makeOrigObj("NAO_IDENTIFICADO", "Sem UF / Pessoa Física"),
		},
		"por_uf":                porUF,
		"por_modalidade_origem": porModOrigem,
		"top_municipios_pe":     topMunPE,
		"top_credores_pe":       fetchTopCredores("d.uf_credor_clean = 'PE'"),
		"top_credores_fora":     fetchTopCredores("d.uf_credor_clean IS NOT NULL AND d.uf_credor_clean != '' AND d.uf_credor_clean != 'NONE' AND d.uf_credor_clean != 'PE'"),
	}

	cacheGastosMutex.Lock()
	cacheGastosData[cacheKey] = res
	cacheGastosMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// PostGastosEstaduaisDetalhamento retorna a lista analítica paginada de liquidações.
func PostGastosEstaduaisDetalhamento(c *gin.Context) {
	if !efiscoTabelaExiste("v_efisco_liquidacao") {
		c.JSON(http.StatusOK, gin.H{"disponivel": false, "total_registros": 0, "itens": []DetalhamentoItem{}})
		return
	}

	req := parseGastosEstaduaisRequest(c)
	if req.Ano == 0 {
		req.Ano = resolverAnoPadraoEfisco()
	}
	if req.Limite <= 0 || req.Limite > 1000 {
		req.Limite = 200
	}
	if req.Offset < 0 {
		req.Offset = 0
	}

	whereSQL, args := buildEfiscoWhere(req, "l", true, true)
	if busca := strings.TrimSpace(req.Busca); busca != "" {
		like := "%" + strings.ToLower(busca) + "%"
		whereSQL += ` AND (
			LOWER(CAST(l.chave_convenio AS VARCHAR)) LIKE ?
			OR LOWER(CAST(l.gpoacaocad_nm AS VARCHAR)) LIKE ?
			OR LOWER(CAST(l.gposubcad_nm AS VARCHAR)) LIKE ?
			OR LOWER(CAST(l.pessoa_nm_razao_social AS VARCHAR)) LIKE ?
			OR LOWER(CAST(l.sg_ugc AS VARCHAR)) LIKE ?
		)`
		args = append(args, like, like, like, like, like)
	}

	var totalReg int64
	qCount := fmt.Sprintf("SELECT COUNT(*) FROM v_efisco_liquidacao l WHERE %s", whereSQL)
	_ = DuckDB.QueryRow(qCount, args...).Scan(&totalReg)

	dimDocCTE := ""
	ufSelect := "'' AS uf_credor"
	joinDim := ""
	if efiscoTabelaExiste("v_efisco_dim_credor") {
		dimDocCTE = `
			WITH dim_doc AS (
				SELECT nu_documento_credor, ANY_VALUE(uf_credor_clean) AS uf_credor_clean
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			)
		`
		ufSelect = "COALESCE(d.uf_credor_clean, '') AS uf_credor"
		joinDim = "LEFT JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor"
	}

	argsList := append(append([]interface{}{}, args...), req.Limite, req.Offset)
	qList := dimDocCTE + fmt.Sprintf(`
		SELECT
			COALESCE(CAST(l.chave_convenio AS VARCHAR), ''),
			COALESCE(l.ano_clean, 0),
			COALESCE(LPAD(TRIM(CAST(l.mes_liquidacao AS VARCHAR)), 2, '0'), ''),
			COALESCE(TRIM(CAST(l.sg_ugc AS VARCHAR)), ''),
			COALESCE(TRIM(CAST(l.gpoacaocad_nm AS VARCHAR)), ''),
			COALESCE(TRIM(CAST(l.gposubcad_nm AS VARCHAR)), ''),
			COALESCE(l.mod_clean, ''),
			COALESCE(TRIM(CAST(l.fonterecur_cd AS VARCHAR)), ''),
			COALESCE(TRIM(CAST(l.fonterecur_nm AS VARCHAR)), ''),
			COALESCE(TRIM(CAST(l.nu_documento_credor AS VARCHAR)), ''),
			COALESCE(TRIM(CAST(l.pessoa_nm_razao_social AS VARCHAR)), ''),
			%s,
			COALESCE(l.val_clean, 0)
		FROM v_efisco_liquidacao l
		%s
		WHERE %s
		ORDER BY l.val_clean DESC
		LIMIT ? OFFSET ?
	`, ufSelect, joinDim, whereSQL)

	itens := []DetalhamentoItem{}
	rows, err := DuckDB.Query(qList, argsList...)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var it DetalhamentoItem
			if err := rows.Scan(
				&it.ChaveConvenio, &it.Ano, &it.Mes, &it.SGUGC,
				&it.Acao, &it.Subacao, &it.Modalidade,
				&it.FonteCodigo, &it.FonteNome, &it.CNPJ, &it.Credor,
				&it.UFCredor, &it.ValorLiquidado,
			); err == nil {
				it.ValorLiquidado = round2(it.ValorLiquidado)
				itens = append(itens, it)
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"disponivel":      true,
		"total_registros": totalReg,
		"limite":          req.Limite,
		"offset":          req.Offset,
		"itens":           itens,
	})
}
