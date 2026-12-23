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
	Codigo        string `json:"codigo"`
	Nome          string `json:"nome"`
	FonteAgregada string `json:"fonte_agregada"`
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
				SUBSTR(TRIM(CAST(cod_ibge_credor AS VARCHAR)), 1, 6) AS ibge6_credor,
				TRIM(CAST(municipio_credor AS VARCHAR)) AS municipio_credor,
				UPPER(TRIM(CAST(uf_credor AS VARCHAR))) AS uf_credor_clean,
				COALESCE(NULLIF(TRIM(CAST(origem_estabelecimento AS VARCHAR)), ''), 'Não identificado') AS origem_estabelecimento,
				SUBSTR(TRIM(CAST(cod_ibge_municipio_repasse AS VARCHAR)), 1, 6) AS ibge6_repasse,
				TRIM(CAST(municipio_repasse AS VARCHAR)) AS municipio_repasse,
				COALESCE(TRY_CAST(is_regionalizado AS INTEGER), 0) AS is_regionalizado,
				COALESCE(NULLIF(TRIM(CAST(criterio_regionalizacao AS VARCHAR)), ''), 'Sede CNPJ (não regionalizado)') AS criterio_regionalizacao,
				COALESCE(TRY_CAST(valor_liquido_le_2 AS DOUBLE), 0.0) AS val_clean
			FROM read_parquet('%s')
		`, path)
		if _, err := db.Exec(q); err != nil {
			log.Printf("⚠️ [Gastos Estaduais] Erro ao carregar v_efisco_bridge: %v", err)
		} else {
			_, _ = db.Exec("CREATE INDEX IF NOT EXISTS idx_efisco_bridge_ano_mod ON v_efisco_bridge (ano_clean, mod_clean)")
			_, _ = db.Exec("CREATE INDEX IF NOT EXISTS idx_efisco_bridge_credor ON v_efisco_bridge (id_credor)")
			_, _ = db.Exec("CREATE INDEX IF NOT EXISTS idx_efisco_bridge_ibge6 ON v_efisco_bridge (ibge6_repasse)")
			_, _ = db.Exec("CREATE INDEX IF NOT EXISTS idx_efisco_bridge_reg ON v_efisco_bridge (is_regionalizado, ibge6_repasse)")
			_, _ = db.Exec("CREATE INDEX IF NOT EXISTS idx_efisco_bridge_orig ON v_efisco_bridge (origem_estabelecimento)")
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
	fontesAgregadas := []string{}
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

		rowsFA, errFA := DuckDB.Query("SELECT DISTINCT TRIM(CAST(fonte_agregada AS VARCHAR)) AS fa FROM v_efisco_liquidacao WHERE fonte_agregada IS NOT NULL AND TRIM(CAST(fonte_agregada AS VARCHAR)) != '' ORDER BY fa ASC")
		if errFA == nil {
			defer rowsFA.Close()
			for rowsFA.Next() {
				var fa string
				if err := rowsFA.Scan(&fa); err == nil && fa != "" {
					fontesAgregadas = append(fontesAgregadas, fa)
				}
			}
		}

		rowsFontes, errF := DuckDB.Query(`
			SELECT
				TRIM(CAST(fonterecur_cd AS VARCHAR)) AS codigo,
				ANY_VALUE(TRIM(CAST(fonterecur_nm AS VARCHAR))) AS nome,
				ANY_VALUE(COALESCE(TRIM(CAST(fonte_agregada AS VARCHAR)), '')) AS fonte_agregada
			FROM v_efisco_liquidacao
			WHERE fonterecur_cd IS NOT NULL AND TRIM(CAST(fonterecur_cd AS VARCHAR)) != ''
			GROUP BY 1
			ORDER BY 1 ASC
		`)
		if errF == nil {
			defer rowsFontes.Close()
			for rowsFontes.Next() {
				var cod, nome, fa sql.NullString
				if err := rowsFontes.Scan(&cod, &nome, &fa); err == nil && cod.Valid && cod.String != "" {
					fontes = append(fontes, FonteOption{
						Codigo:        cod.String,
						Nome:          nome.String,
						FonteAgregada: fa.String,
					})
				}
			}
		}
	}

	res := gin.H{
		"disponivel":       true,
		"anos":             anos,
		"ano_padrao":       anoPadrao,
		"modalidades":      modalidadesEfisco,
		"ugs":              ugs,
		"fontes_agregadas": fontesAgregadas,
		"fontes":           fontes,
	}

	cacheGastosMutex.Lock()
	cacheGastosFiltros = res
	cacheGastosMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// GastosEstaduaisRequest define os filtros comuns dos endpoints de Gastos Estaduais (suporta seleção única ou múltipla).
type GastosEstaduaisRequest struct {
	Ano             int      `json:"ano"`
	Anos            []int    `json:"anos"`
	Modalidade      string   `json:"modalidade"`
	Modalidades     []string `json:"modalidades"`
	SGUGC           string   `json:"sg_ugc"`
	SGUGCs          []string `json:"sg_ugcs"`
	FonteAgregada   string   `json:"fonte_agregada"`
	FontesAgregadas []string `json:"fontes_agregadas"`
	Fonte           string   `json:"fonte"`
	Fontes          []string `json:"fontes"`
	Busca           string   `json:"busca"`
	Limite          int      `json:"limite"`
	Offset          int      `json:"offset"`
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
	FonteAgregada  string  `json:"fonte_agregada"`
	QtdSubacoes    int64   `json:"qtd_subacoes"`
	ValorLiquidado float64 `json:"valor_liquidado"`
	PctValor       float64 `json:"pct_valor"`
}

func dedupStrings(in []string) []string {
	seen := make(map[string]bool, len(in))
	out := make([]string, 0, len(in))
	for _, raw := range in {
		s := strings.TrimSpace(raw)
		if s == "" || strings.EqualFold(s, "todas") || strings.EqualFold(s, "todos") || strings.EqualFold(s, "all") || seen[s] {
			continue
		}
		seen[s] = true
		out = append(out, s)
	}
	sort.Strings(out)
	return out
}

func dedupInts(in []int) []int {
	seen := make(map[int]bool, len(in))
	out := make([]int, 0, len(in))
	for _, v := range in {
		if v <= 0 || seen[v] {
			continue
		}
		seen[v] = true
		out = append(out, v)
	}
	sort.Ints(out)
	return out
}

func splitCSVQuery(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	return strings.Split(raw, ",")
}

func (r GastosEstaduaisRequest) hasLiqFilters() bool {
	return len(r.SGUGCs) > 0 || len(r.FontesAgregadas) > 0 || len(r.Fontes) > 0
}

func (r GastosEstaduaisRequest) cacheKey(prefix string) string {
	anosStr := make([]string, len(r.Anos))
	for i, a := range r.Anos {
		anosStr[i] = strconv.Itoa(a)
	}
	return fmt.Sprintf("%s|%s|%s|%s|%s|%s",
		prefix,
		strings.Join(anosStr, ","),
		strings.Join(r.Modalidades, ","),
		strings.Join(r.SGUGCs, ","),
		strings.Join(r.FontesAgregadas, ","),
		strings.Join(r.Fontes, ","),
	)
}

func parseGastosEstaduaisRequest(c *gin.Context) GastosEstaduaisRequest {
	var req GastosEstaduaisRequest
	if c.Request.Method == http.MethodPost {
		_ = c.ShouldBindJSON(&req)
	}

	if req.Ano > 0 {
		req.Anos = append(req.Anos, req.Ano)
	}
	if a := strings.TrimSpace(c.Query("ano")); a != "" {
		if parsed, err := strconv.Atoi(a); err == nil && parsed > 0 {
			req.Anos = append(req.Anos, parsed)
		}
	}
	for _, s := range splitCSVQuery(c.Query("anos")) {
		if parsed, err := strconv.Atoi(strings.TrimSpace(s)); err == nil && parsed > 0 {
			req.Anos = append(req.Anos, parsed)
		}
	}
	req.Anos = dedupInts(req.Anos)
	if len(req.Anos) == 0 {
		if def := resolverAnoPadraoEfisco(); def > 0 {
			req.Anos = []int{def}
		}
	}
	if len(req.Anos) > 0 {
		req.Ano = req.Anos[len(req.Anos)-1]
	}

	if req.Modalidade != "" {
		req.Modalidades = append(req.Modalidades, req.Modalidade)
	}
	req.Modalidades = append(req.Modalidades, splitCSVQuery(c.Query("modalidade"))...)
	req.Modalidades = append(req.Modalidades, splitCSVQuery(c.Query("modalidades"))...)
	req.Modalidades = dedupStrings(req.Modalidades)

	if req.SGUGC != "" {
		req.SGUGCs = append(req.SGUGCs, req.SGUGC)
	}
	req.SGUGCs = append(req.SGUGCs, splitCSVQuery(c.Query("sg_ugc"))...)
	req.SGUGCs = append(req.SGUGCs, splitCSVQuery(c.Query("sg_ugcs"))...)
	req.SGUGCs = dedupStrings(req.SGUGCs)

	if req.FonteAgregada != "" {
		req.FontesAgregadas = append(req.FontesAgregadas, req.FonteAgregada)
	}
	req.FontesAgregadas = append(req.FontesAgregadas, splitCSVQuery(c.Query("fonte_agregada"))...)
	req.FontesAgregadas = append(req.FontesAgregadas, splitCSVQuery(c.Query("fontes_agregadas"))...)
	req.FontesAgregadas = dedupStrings(req.FontesAgregadas)

	if req.Fonte != "" {
		req.Fontes = append(req.Fontes, req.Fonte)
	}
	req.Fontes = append(req.Fontes, splitCSVQuery(c.Query("fonte"))...)
	req.Fontes = append(req.Fontes, splitCSVQuery(c.Query("fontes"))...)
	req.Fontes = dedupStrings(req.Fontes)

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

func appendInIntCond(conds *[]string, args *[]interface{}, col string, vals []int) {
	if len(vals) == 0 {
		return
	}
	ph := make([]string, len(vals))
	for i, v := range vals {
		ph[i] = "?"
		*args = append(*args, v)
	}
	*conds = append(*conds, fmt.Sprintf("%s IN (%s)", col, strings.Join(ph, ",")))
}

func appendInStrCond(conds *[]string, args *[]interface{}, col string, vals []string) {
	if len(vals) == 0 {
		return
	}
	ph := make([]string, len(vals))
	for i, v := range vals {
		ph[i] = "?"
		*args = append(*args, v)
	}
	*conds = append(*conds, fmt.Sprintf("%s IN (%s)", col, strings.Join(ph, ",")))
}

func buildEfiscoWhere(req GastosEstaduaisRequest, alias string, includeMod bool, includeLiq bool) (string, []interface{}) {
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	var conds []string
	var args []interface{}

	appendInIntCond(&conds, &args, prefix+"ano_clean", req.Anos)
	if includeMod {
		appendInStrCond(&conds, &args, prefix+"mod_clean", req.Modalidades)
	}
	if includeLiq {
		appendInStrCond(&conds, &args, "TRIM(CAST("+prefix+"sg_ugc AS VARCHAR))", req.SGUGCs)
		appendInStrCond(&conds, &args, "TRIM(CAST("+prefix+"fonte_agregada AS VARCHAR))", req.FontesAgregadas)
		appendInStrCond(&conds, &args, "TRIM(CAST("+prefix+"fonterecur_cd AS VARCHAR))", req.Fontes)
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

	cacheKey := req.cacheKey("resumo")
	cacheGastosMutex.RLock()
	if cached, ok := cacheGastosData[cacheKey]; ok {
		cacheGastosMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheGastosMutex.RUnlock()

	useLiq := req.hasLiqFilters() && efiscoTabelaExiste("v_efisco_liquidacao")

	// 1. KPIs Globais (evita N:N usando v_efisco_bridge quando sem filtro de UG/Fonte)
	var totalValor, valorRegionalizado float64
	var totalSubacoes, totalCredores, totalMunicipios int64
	var antValor float64
	var antSubacoes int64

	if !useLiq {
		whereSQL, args := buildEfiscoWhere(req, "b", true, false)
		qKPI := fmt.Sprintf(`
			SELECT
				COALESCE(SUM(b.val_clean), 0),
				COALESCE(SUM(CASE WHEN b.is_regionalizado = 1 AND b.ibge6_repasse IS NOT NULL AND SUBSTR(b.ibge6_repasse, 1, 2) = '26' THEN b.val_clean ELSE 0 END), 0),
				COUNT(DISTINCT b.chave_convenio),
				COUNT(DISTINCT b.id_credor),
				COUNT(DISTINCT CASE WHEN b.is_regionalizado = 1 AND b.ibge6_repasse IS NOT NULL AND SUBSTR(b.ibge6_repasse, 1, 2) = '26' THEN b.ibge6_repasse END)
			FROM v_efisco_bridge b
			WHERE %s
		`, whereSQL)
		_ = DuckDB.QueryRow(qKPI, args...).Scan(&totalValor, &valorRegionalizado, &totalSubacoes, &totalCredores, &totalMunicipios)

		if len(req.Anos) == 1 && req.Anos[0] > 0 {
			reqAnt := req
			reqAnt.Anos = []int{req.Anos[0] - 1}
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

		// Municípios alcançados e valor regionalizado (todas as modalidades exceto 90, em PE)
		qMun := fmt.Sprintf(`
			WITH dim_doc AS (
				SELECT
					nu_documento_credor,
					COALESCE(NULLIF(ANY_VALUE(ibge6_repasse), ''), ANY_VALUE(ibge6_credor)) AS mun_ibge6
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			)
			SELECT
				COUNT(DISTINCT d.mun_ibge6),
				COALESCE(SUM(l.val_clean), 0)
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d
				ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s AND l.mod_clean != '90' AND d.mun_ibge6 IS NOT NULL AND SUBSTR(d.mun_ibge6, 1, 2) = '26'
		`, whereSQL)
		_ = DuckDB.QueryRow(qMun, args...).Scan(&totalMunicipios, &valorRegionalizado)

		if len(req.Anos) == 1 && req.Anos[0] > 0 {
			reqAnt := req
			reqAnt.Anos = []int{req.Anos[0] - 1}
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

	// 3. Participação das Emendas Parlamentares (todas as modalidades, inclusive Mod. 90) e Fontes de Recursos (todas as modalidades)
	var emendasResp gin.H
	var fontesResumoResp gin.H
	var serieAnual []SerieTemporalPonto
	var serieMensal []SerieTemporalPonto

	if efiscoTabelaExiste("v_efisco_liquidacao") {
		whereLiqAll, argsLiqAll := buildEfiscoWhere(req, "l", true, true)
		qEmendas := fmt.Sprintf(`
			SELECT
				l.mod_clean,
				COUNT(DISTINCT l.chave_convenio) AS univ_sub,
				COALESCE(SUM(l.val_clean), 0) AS univ_val,
				COUNT(DISTINCT CASE WHEN LOWER(CAST(l.gposubcad_nm AS VARCHAR)) LIKE '%%emenda%%' THEN l.chave_convenio END) AS em_sub,
				COALESCE(SUM(CASE WHEN LOWER(CAST(l.gposubcad_nm AS VARCHAR)) LIKE '%%emenda%%' THEN l.val_clean ELSE 0 END), 0) AS em_val
			FROM v_efisco_liquidacao l
			WHERE %s
			GROUP BY l.mod_clean
			ORDER BY l.mod_clean
		`, whereLiqAll)

		var univSubTot, emSubTot int64
		var univValTot, emValTot float64
		emPorMod := []gin.H{}
		rowsEm, errEm := DuckDB.Query(qEmendas, argsLiqAll...)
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
					pctVal := 0.0
					if uVal > 0 {
						pctVal = round2((eVal / uVal) * 100)
					}
					emPorMod = append(emPorMod, gin.H{
						"modalidade":   mod,
						"univ_sub":     uSub,
						"univ_valor":   round2(uVal),
						"emenda_sub":   eSub,
						"emenda_valor": round2(eVal),
						"pct_subacoes": pctSub,
						"pct_valor":    pctVal,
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
			"subacoes_emendas":  emSubTot,
			"universo_subacoes": univSubTot,
			"valor_emendas":     round2(emValTot),
			"universo_valor":    round2(univValTot),
			"pct_subacoes":      emPctSub,
			"pct_valor":         emPctVal,
			"por_modalidade":    emPorMod,
		}

		// Fontes de Recursos (todas as modalidades) agrupadas por fonte_agregada
		qFontesGrp := fmt.Sprintf(`
			SELECT
				COALESCE(NULLIF(TRIM(CAST(l.fonte_agregada AS VARCHAR)), ''), 'Outras Fontes') AS grupo,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				COALESCE(SUM(l.val_clean), 0) AS valor
			FROM v_efisco_liquidacao l
			WHERE %s
			GROUP BY 1
			ORDER BY valor DESC
		`, whereLiqAll)

		var fTotSub int64
		var fTotVal float64
		gruposFontes := []FonteMacroResumo{}
		rowsFG, errFG := DuckDB.Query(qFontesGrp, argsLiqAll...)
		if errFG == nil {
			defer rowsFG.Close()
			for rowsFG.Next() {
				var grp string
				var sub int64
				var val float64
				if err := rowsFG.Scan(&grp, &sub, &val); err == nil {
					gruposFontes = append(gruposFontes, FonteMacroResumo{
						Grupo:          grp,
						Label:          grp,
						QtdSubacoes:    sub,
						ValorLiquidado: round2(val),
					})
					fTotSub += sub
					fTotVal += val
				}
			}
		}
		for i := range gruposFontes {
			if fTotSub > 0 {
				gruposFontes[i].PctSubacoes = round2((float64(gruposFontes[i].QtdSubacoes) / float64(fTotSub)) * 100)
			}
			if fTotVal > 0 {
				gruposFontes[i].PctValor = round2((gruposFontes[i].ValorLiquidado / fTotVal) * 100)
			}
		}

		// Top 12 fontes individuais (todas as modalidades)
		topFontes := []FonteDetalheItem{}
		qTopF := fmt.Sprintf(`
			SELECT
				TRIM(CAST(l.fonterecur_cd AS VARCHAR)) AS cod,
				ANY_VALUE(TRIM(CAST(l.fonterecur_nm AS VARCHAR))) AS nome,
				ANY_VALUE(COALESCE(NULLIF(TRIM(CAST(l.fonte_agregada AS VARCHAR)), ''), 'Outras Fontes')) AS fa,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				COALESCE(SUM(l.val_clean), 0) AS valor
			FROM v_efisco_liquidacao l
			WHERE %s
			GROUP BY 1
			ORDER BY valor DESC
			LIMIT 12
		`, whereLiqAll)
		rowsTopF, errTopF := DuckDB.Query(qTopF, argsLiqAll...)
		if errTopF == nil {
			defer rowsTopF.Close()
			for rowsTopF.Next() {
				var cod, nome, fa sql.NullString
				var sub int64
				var val float64
				if err := rowsTopF.Scan(&cod, &nome, &fa, &sub, &val); err == nil {
					pct := 0.0
					if fTotVal > 0 {
						pct = round2((val / fTotVal) * 100)
					}
					topFontes = append(topFontes, FonteDetalheItem{
						Codigo:         cod.String,
						Nome:           nome.String,
						FonteAgregada:  fa.String,
						QtdSubacoes:    sub,
						ValorLiquidado: round2(val),
						PctValor:       pct,
					})
				}
			}
		}

		fontesResumoResp = gin.H{
			"total_subacoes": fTotSub,
			"total_valor":    round2(fTotVal),
			"grupos":         gruposFontes,
			"top_fontes":     topFontes,
		}

		// Série Mensal dos anos selecionados
		if len(req.Anos) > 0 {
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
	reqSemAno.Anos = nil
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

	// 2b. Quebras para o flip dos KPIs (Regionalização por modalidade, Municípios por modalidade e Credores por origem)
	type modRegItem struct {
		Codigo            string  `json:"codigo"`
		ValorTotal        float64 `json:"valor_total"`
		ValorReg          float64 `json:"valor_regionalizado"`
		PctReg            float64 `json:"pct_regionalizado"`
		QtdMunicipios     int64   `json:"qtd_municipios"`
		PctMunicipios     float64 `json:"pct_municipios"`
	}
	const totalMunsPE = 185.0
	modRegMap := make(map[string]modRegItem)
	for _, m := range modalidadesEfisco {
		modRegMap[m.Codigo] = modRegItem{Codigo: m.Codigo}
	}
	credoresOrigem := gin.H{
		"total":          int64(0),
		"pe_qtd":         int64(0),
		"pe_pct":         0.0,
		"fora_pe_qtd":    int64(0),
		"fora_pe_pct":    0.0,
		"nao_ident_qtd":  int64(0),
		"nao_ident_pct":  0.0,
	}

	if !useLiq {
		whereModReg, argsModReg := buildEfiscoWhere(req, "b", false, false)
		qModReg := fmt.Sprintf(`
			SELECT
				b.mod_clean,
				COALESCE(SUM(b.val_clean), 0),
				COALESCE(SUM(CASE WHEN b.is_regionalizado = 1 AND b.ibge6_repasse IS NOT NULL AND SUBSTR(b.ibge6_repasse, 1, 2) = '26' THEN b.val_clean ELSE 0 END), 0),
				COUNT(DISTINCT CASE WHEN b.is_regionalizado = 1 AND b.ibge6_repasse IS NOT NULL AND SUBSTR(b.ibge6_repasse, 1, 2) = '26' THEN b.ibge6_repasse END)
			FROM v_efisco_bridge b
			WHERE %s
			GROUP BY b.mod_clean
		`, whereModReg)
		if rowsMR, errMR := DuckDB.Query(qModReg, argsModReg...); errMR == nil {
			for rowsMR.Next() {
				var cod string
				var vTot, vReg float64
				var qMun int64
				if rowsMR.Scan(&cod, &vTot, &vReg, &qMun) == nil {
					if it, ok := modRegMap[cod]; ok {
						it.ValorTotal = round2(vTot)
						it.ValorReg = round2(vReg)
						if vTot > 0 {
							it.PctReg = round2((vReg / vTot) * 100)
							if it.PctReg > 100 {
								it.PctReg = 100
							}
						}
						it.QtdMunicipios = qMun
						it.PctMunicipios = round2((float64(qMun) / totalMunsPE) * 100)
						if it.PctMunicipios > 100 {
							it.PctMunicipios = 100
						}
						modRegMap[cod] = it
					}
				}
			}
			_ = rowsMR.Close()
		}

		whereCred, argsCred := buildEfiscoWhere(req, "b", true, false)
		qCredOrig := fmt.Sprintf(`
			SELECT
				b.origem_estabelecimento,
				COUNT(DISTINCT b.id_credor)
			FROM v_efisco_bridge b
			WHERE %s
			GROUP BY 1
		`, whereCred)
		if rowsCO, errCO := DuckDB.Query(qCredOrig, argsCred...); errCO == nil {
			var peQ, foraQ, niQ int64
			for rowsCO.Next() {
				var orig string
				var q int64
				if rowsCO.Scan(&orig, &q) == nil {
					switch orig {
					case "PE":
						peQ += q
					case "Fora de PE":
						foraQ += q
					default:
						niQ += q
					}
				}
			}
			_ = rowsCO.Close()
			totC := peQ + foraQ + niQ
			if totC > 0 {
				credoresOrigem = gin.H{
					"total":         totC,
					"pe_qtd":        peQ,
					"pe_pct":        round2((float64(peQ) / float64(totC)) * 100),
					"fora_pe_qtd":   foraQ,
					"fora_pe_pct":   round2((float64(foraQ) / float64(totC)) * 100),
					"nao_ident_qtd": niQ,
					"nao_ident_pct": round2((float64(niQ) / float64(totC)) * 100),
				}
			}
		}
	} else {
		whereModReg, argsModReg := buildEfiscoWhere(req, "l", false, true)
		qModReg := fmt.Sprintf(`
			WITH dim_doc AS (
				SELECT
					nu_documento_credor,
					COALESCE(NULLIF(ANY_VALUE(ibge6_repasse), ''), ANY_VALUE(ibge6_credor)) AS mun_ibge6
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			)
			SELECT
				l.mod_clean,
				COALESCE(SUM(l.val_clean), 0),
				COALESCE(SUM(CASE WHEN l.mod_clean != '90' AND d.mun_ibge6 IS NOT NULL AND SUBSTR(d.mun_ibge6, 1, 2) = '26' THEN l.val_clean ELSE 0 END), 0),
				COUNT(DISTINCT CASE WHEN l.mod_clean != '90' AND d.mun_ibge6 IS NOT NULL AND SUBSTR(d.mun_ibge6, 1, 2) = '26' THEN d.mun_ibge6 END)
			FROM v_efisco_liquidacao l
			LEFT JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s
			GROUP BY l.mod_clean
		`, whereModReg)
		if rowsMR, errMR := DuckDB.Query(qModReg, argsModReg...); errMR == nil {
			for rowsMR.Next() {
				var cod string
				var vTot, vReg float64
				var qMun int64
				if rowsMR.Scan(&cod, &vTot, &vReg, &qMun) == nil {
					if it, ok := modRegMap[cod]; ok {
						it.ValorTotal = round2(vTot)
						it.ValorReg = round2(vReg)
						if vTot > 0 {
							it.PctReg = round2((vReg / vTot) * 100)
							if it.PctReg > 100 {
								it.PctReg = 100
							}
						}
						it.QtdMunicipios = qMun
						it.PctMunicipios = round2((float64(qMun) / totalMunsPE) * 100)
						if it.PctMunicipios > 100 {
							it.PctMunicipios = 100
						}
						modRegMap[cod] = it
					}
				}
			}
			_ = rowsMR.Close()
		}

		whereCred, argsCred := buildEfiscoWhere(req, "l", true, true)
		qCredOrig := fmt.Sprintf(`
			WITH dim_doc AS (
				SELECT nu_documento_credor, ANY_VALUE(uf_credor_clean) AS uf_credor_clean
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			)
			SELECT
				CASE
					WHEN d.uf_credor_clean = 'PE' THEN 'PE'
					WHEN d.uf_credor_clean IS NOT NULL AND d.uf_credor_clean != '' AND d.uf_credor_clean != 'NONE' THEN 'Fora de PE'
					ELSE 'Não identificado'
				END AS orig,
				COUNT(DISTINCT NULLIF(TRIM(CAST(l.nu_documento_credor AS VARCHAR)), ''))
			FROM v_efisco_liquidacao l
			LEFT JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s
			GROUP BY 1
		`, whereCred)
		if rowsCO, errCO := DuckDB.Query(qCredOrig, argsCred...); errCO == nil {
			var peQ, foraQ, niQ int64
			for rowsCO.Next() {
				var orig string
				var q int64
				if rowsCO.Scan(&orig, &q) == nil {
					switch orig {
					case "PE":
						peQ += q
					case "Fora de PE":
						foraQ += q
					default:
						niQ += q
					}
				}
			}
			_ = rowsCO.Close()
			totC := peQ + foraQ + niQ
			if totC > 0 {
				credoresOrigem = gin.H{
					"total":         totC,
					"pe_qtd":        peQ,
					"pe_pct":        round2((float64(peQ) / float64(totC)) * 100),
					"fora_pe_qtd":   foraQ,
					"fora_pe_pct":   round2((float64(foraQ) / float64(totC)) * 100),
					"nao_ident_qtd": niQ,
					"nao_ident_pct": round2((float64(niQ) / float64(totC)) * 100),
				}
			}
		}
	}

	regPorModResp := make([]modRegItem, 0, len(modalidadesEfisco))
	for _, m := range modalidadesEfisco {
		regPorModResp = append(regPorModResp, modRegMap[m.Codigo])
	}

	// 2c. Quebra Despesa Regular vs. DEA (Despesas de Exercícios Anteriores) via v_efisco_liquidacao
	deaResumo := gin.H{
		"disponivel":    false,
		"dea_valor":     0.0,
		"dea_pct":       0.0,
		"regular_valor": 0.0,
		"regular_pct":   0.0,
		"total":         0.0,
	}
	if efiscoTabelaExiste("v_efisco_liquidacao") {
		whereDEA, argsDEA := buildEfiscoWhere(req, "l", true, true)
		qDEA := fmt.Sprintf(`
			SELECT
				CASE WHEN UPPER(TRIM(CAST(l.fichafinan_in_dea AS VARCHAR))) IN ('S', 'SIM', '1', 'TRUE') THEN 'DEA' ELSE 'REGULAR' END AS tipo_dea,
				COALESCE(SUM(l.val_clean), 0) AS valor
			FROM v_efisco_liquidacao l
			WHERE %s
			GROUP BY 1
		`, whereDEA)
		if rowsDEA, errDEA := DuckDB.Query(qDEA, argsDEA...); errDEA == nil {
			var vDEA, vReg float64
			for rowsDEA.Next() {
				var tipo string
				var v float64
				if rowsDEA.Scan(&tipo, &v) == nil {
					if tipo == "DEA" {
						vDEA += v
					} else {
						vReg += v
					}
				}
			}
			_ = rowsDEA.Close()
			totDEA := vDEA + vReg
			if totDEA > 0 {
				deaResumo = gin.H{
					"disponivel":    true,
					"dea_valor":     round2(vDEA),
					"dea_pct":       round2((vDEA / totDEA) * 100),
					"regular_valor": round2(vReg),
					"regular_pct":   round2((vReg / totDEA) * 100),
					"total":         round2(totDEA),
				}
			}
		} else {
			log.Printf("⚠️ [Gastos Estaduais] Erro ao consultar fichafinan_in_dea: %v", errDEA)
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

	pctRegionalizado := 0.0
	pctNaoRegionalizado := 0.0
	if totalValor > 0 {
		pctRegionalizado = round2((valorRegionalizado / totalValor) * 100)
		if pctRegionalizado > 100 {
			pctRegionalizado = 100
		}
		pctNaoRegionalizado = round2(100 - pctRegionalizado)
	}

	// 6. Objeto Temático: SECULT, SETUR, SECTI, SEDUH, SEE, SES (combo) e Demais Temas
	temaOrder := []string{"SECULT", "SETUR", "SECTI", "SEDUH", "SEE", "SES", "DEMAIS"}
	temaMeta := map[string]struct {
		Nome      string
		Subtitulo string
	}{
		"SECULT": {Nome: "SECULT", Subtitulo: "Cultura"},
		"SETUR":  {Nome: "SETUR", Subtitulo: "Turismo e Lazer"},
		"SECTI":  {Nome: "SECTI", Subtitulo: "Ciência, Tecnologia e Inovação"},
		"SEDUH":  {Nome: "SEDUH", Subtitulo: "Desenvolvimento Urbano e Habitação"},
		"SEE":    {Nome: "SEE", Subtitulo: "Educação e Esportes"},
		"SES":    {Nome: "SES", Subtitulo: "Saúde (SES, FES-PE, HAM, HBL, HGV, HR, HRA, HOF)"},
		"DEMAIS": {Nome: "Demais Temas", Subtitulo: "Demais órgãos e secretarias"},
	}

	type secTematicaRow struct {
		Chave         string             `json:"chave"`
		SGUGC         string             `json:"sg_ugc"`
		Subtitulo     string             `json:"subtitulo"`
		ValorTotal    float64            `json:"valor_total"`
		PorModalidade map[string]float64 `json:"por_modalidade"`
		PctModalidade map[string]float64 `json:"pct_modalidade"`
	}
	type munTematicoRow struct {
		IBGE6      string             `json:"ibge6"`
		Municipio  string             `json:"municipio"`
		ValorTotal float64            `json:"valor_total"`
		PorUG      map[string]float64 `json:"por_ug,omitempty"`
	}
	secTemMap := make(map[string]*secTematicaRow, len(temaOrder))
	for _, k := range temaOrder {
		m := temaMeta[k]
		secTemMap[k] = &secTematicaRow{
			Chave:         k,
			SGUGC:         m.Nome,
			Subtitulo:     m.Subtitulo,
			PorModalidade: make(map[string]float64),
			PctModalidade: make(map[string]float64),
		}
	}
	topMunTematicos := make([]munTematicoRow, 0, 10)
	topMunPorTema := make(map[string][]munTematicoRow, len(temaOrder)+1)
	for _, k := range temaOrder {
		topMunPorTema[k] = []munTematicoRow{}
	}

	temaCaseExpr := `
		CASE
			WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'SECULT' THEN 'SECULT'
			WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'SETUR' THEN 'SETUR'
			WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'SECTI' THEN 'SECTI'
			WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'SEDUH' THEN 'SEDUH'
			WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'SEE' THEN 'SEE'
			WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) IN ('SES', 'FES-PE', 'HAM', 'HBL', 'HGV', 'HR', 'HRA', 'HOF') THEN 'SES'
			ELSE 'DEMAIS'
		END
	`

	if efiscoTabelaExiste("v_efisco_liquidacao") {
		whereTem, argsTem := buildEfiscoWhere(req, "l", true, true)
		qTemSec := fmt.Sprintf(`
			SELECT
				%s AS tema_key,
				l.mod_clean,
				COALESCE(SUM(l.val_clean), 0) AS valor
			FROM v_efisco_liquidacao l
			WHERE %s
			GROUP BY 1, 2
		`, temaCaseExpr, whereTem)
		rowsTemSec, errTemSec := DuckDB.Query(qTemSec, argsTem...)
		if errTemSec == nil {
			defer rowsTemSec.Close()
			for rowsTemSec.Next() {
				var ug, mod string
				var val float64
				if err := rowsTemSec.Scan(&ug, &mod, &val); err == nil {
					if row, ok := secTemMap[ug]; ok {
						v := round2(val)
						row.PorModalidade[mod] = v
						row.ValorTotal = round2(row.ValorTotal + v)
					}
				}
			}
		}
		for _, k := range temaOrder {
			row := secTemMap[k]
			if row.ValorTotal > 0 {
				for mod, v := range row.PorModalidade {
					row.PctModalidade[mod] = round2((v / row.ValorTotal) * 100)
				}
			}
		}

		// Top 10 municípios por tema (para filtro rápido ao clicar na linha — todas modalidades exceto 90 em PE)
		qTemMunPorTema := fmt.Sprintf(`
			WITH dim_doc AS (
				SELECT
					nu_documento_credor,
					COALESCE(NULLIF(ANY_VALUE(ibge6_repasse), ''), ANY_VALUE(ibge6_credor)) AS mun_ibge6,
					COALESCE(NULLIF(ANY_VALUE(municipio_repasse), ''), ANY_VALUE(municipio_credor)) AS mun_nome
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			),
			agg AS (
				SELECT
					%s AS tema_key,
					d.mun_ibge6 AS ibge6_repasse,
					ANY_VALUE(NULLIF(d.mun_nome, '')) AS mun,
					COALESCE(SUM(l.val_clean), 0) AS valor_total
				FROM v_efisco_liquidacao l
				INNER JOIN dim_doc d
					ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
				WHERE %s
					AND l.mod_clean != '90'
					AND d.mun_ibge6 IS NOT NULL
					AND SUBSTR(d.mun_ibge6, 1, 2) = '26'
				GROUP BY 1, 2
			),
			ranked AS (
				SELECT *, ROW_NUMBER() OVER (PARTITION BY tema_key ORDER BY valor_total DESC) AS rn
				FROM agg
			)
			SELECT tema_key, ibge6_repasse, mun, valor_total
			FROM ranked
			WHERE rn <= 10
			ORDER BY tema_key, valor_total DESC
		`, temaCaseExpr, whereTem)
		rowsTemPorTema, errTemPorTema := DuckDB.Query(qTemMunPorTema, argsTem...)
		if errTemPorTema == nil {
			defer rowsTemPorTema.Close()
			for rowsTemPorTema.Next() {
				var tk, ibge6 string
				var mun sql.NullString
				var vTot float64
				if err := rowsTemPorTema.Scan(&tk, &ibge6, &mun, &vTot); err == nil {
					nome := mun.String
					if nome == "" {
						nome = ibge6
					}
					topMunPorTema[tk] = append(topMunPorTema[tk], munTematicoRow{
						IBGE6:      ibge6,
						Municipio:  nome,
						ValorTotal: round2(vTot),
					})
				}
			}
		}

		// Top 10 consolidado dos 6 temas prioritários (SECULT, SETUR, SECTI, SEDUH, SEE, SES)
		qTemMun := fmt.Sprintf(`
			WITH dim_doc AS (
				SELECT
					nu_documento_credor,
					COALESCE(NULLIF(ANY_VALUE(ibge6_repasse), ''), ANY_VALUE(ibge6_credor)) AS mun_ibge6,
					COALESCE(NULLIF(ANY_VALUE(municipio_repasse), ''), ANY_VALUE(municipio_credor)) AS mun_nome
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			)
			SELECT
				d.mun_ibge6,
				ANY_VALUE(NULLIF(d.mun_nome, '')) AS mun,
				COALESCE(SUM(l.val_clean), 0) AS valor_total,
				COALESCE(SUM(CASE WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'SECULT' THEN l.val_clean ELSE 0 END), 0) AS v_secult,
				COALESCE(SUM(CASE WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'SETUR' THEN l.val_clean ELSE 0 END), 0) AS v_setur,
				COALESCE(SUM(CASE WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'SECTI' THEN l.val_clean ELSE 0 END), 0) AS v_secti,
				COALESCE(SUM(CASE WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'SEDUH' THEN l.val_clean ELSE 0 END), 0) AS v_seduh,
				COALESCE(SUM(CASE WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'SEE' THEN l.val_clean ELSE 0 END), 0) AS v_see,
				COALESCE(SUM(CASE WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) IN ('SES', 'FES-PE', 'HAM', 'HBL', 'HGV', 'HR', 'HRA', 'HOF') THEN l.val_clean ELSE 0 END), 0) AS v_ses
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d
				ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s
				AND l.mod_clean != '90'
				AND TRIM(CAST(l.sg_ugc AS VARCHAR)) IN ('SECULT', 'SETUR', 'SECTI', 'SEDUH', 'SEE', 'SES', 'FES-PE', 'HAM', 'HBL', 'HGV', 'HR', 'HRA', 'HOF')
				AND d.mun_ibge6 IS NOT NULL
				AND SUBSTR(d.mun_ibge6, 1, 2) = '26'
			GROUP BY d.mun_ibge6
			ORDER BY valor_total DESC
			LIMIT 10
		`, whereTem)
		rowsTemMun, errTemMun := DuckDB.Query(qTemMun, argsTem...)
		if errTemMun == nil {
			defer rowsTemMun.Close()
			for rowsTemMun.Next() {
				var ibge6 string
				var mun sql.NullString
				var vTot, vSecult, vSetur, vSecti, vSeduh, vSee, vSes float64
				if err := rowsTemMun.Scan(&ibge6, &mun, &vTot, &vSecult, &vSetur, &vSecti, &vSeduh, &vSee, &vSes); err == nil {
					nome := mun.String
					if nome == "" {
						nome = ibge6
					}
					topMunTematicos = append(topMunTematicos, munTematicoRow{
						IBGE6:      ibge6,
						Municipio:  nome,
						ValorTotal: round2(vTot),
						PorUG: map[string]float64{
							"SECULT": round2(vSecult),
							"SETUR":  round2(vSetur),
							"SECTI":  round2(vSecti),
							"SEDUH":  round2(vSeduh),
							"SEE":    round2(vSee),
							"SES":    round2(vSes),
						},
					})
				}
			}
		}
	}

	secTemResp := make([]secTematicaRow, 0, len(temaOrder))
	for _, ug := range temaOrder {
		secTemResp = append(secTemResp, *secTemMap[ug])
	}

	res := gin.H{
		"disponivel": true,
		"filtros": gin.H{
			"anos":             req.Anos,
			"modalidades":      req.Modalidades,
			"sg_ugcs":          req.SGUGCs,
			"fontes_agregadas": req.FontesAgregadas,
			"fontes":           req.Fontes,
		},
		"kpis": gin.H{
			"valor_total":           round2(totalValor),
			"valor_anterior":        round2(antValor),
			"var_valor_pct":         calcVarPct(totalValor, antValor),
			"valor_regionalizado":   round2(valorRegionalizado),
			"pct_regionalizado":     pctRegionalizado,
			"pct_nao_regionalizado": pctNaoRegionalizado,
			"qtd_subacoes":          totalSubacoes,
			"subacoes_anterior":     antSubacoes,
			"var_subacoes_pct":      calcVarPct(float64(totalSubacoes), float64(antSubacoes)),
			"qtd_credores":          totalCredores,
			"qtd_municipios":        totalMunicipios,
			"regionalizacao_por_modalidade": regPorModResp,
			"credores_por_origem":           credoresOrigem,
			"dea_breakdown":                 deaResumo,
			"consolidado_transf": gin.H{
				"valor_liquidado": round2(transfValor),
				"qtd_subacoes":    transfSub,
				"qtd_credores":    transfCred,
				"pct_valor":       pctTransf,
			},
		},
		"modalidades":   modalidadesResp,
		"emendas":       emendasResp,
		"fontes_resumo": fontesResumoResp,
		"serie_anual":   serieAnual,
		"serie_mensal":  serieMensal,
		"tematico_secretarias": gin.H{
			"secretarias":             secTemResp,
			"top_municipios":          topMunTematicos,
			"top_municipios_por_tema": topMunPorTema,
		},
	}

	cacheGastosMutex.Lock()
	cacheGastosData[cacheKey] = res
	cacheGastosMutex.Unlock()

	c.JSON(http.StatusOK, res)
}

// MunicipioMapaItem representa um município no mapa de gastos estaduais nos municípios.
type MunicipioMapaItem struct {
	IBGE6          string              `json:"ibge6"`
	Municipio      string              `json:"municipio"`
	Populacao      float64             `json:"populacao"`
	ValorTotal     float64             `json:"valor_total"`
	ValorPerCapita float64             `json:"valor_per_capita"`
	ValorEmendas   float64             `json:"valor_emendas"`
	PctEmendas     float64             `json:"pct_emendas"`
	QtdSubacoes    int64               `json:"qtd_subacoes"`
	QtdCredores    int64               `json:"qtd_credores"`
	PorModalidade  map[string]float64  `json:"por_modalidade"`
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
	ValorEmendas     float64  `json:"valor_emendas"`
	PctMunicipio     float64  `json:"pct_municipio"`
	Modalidades      []string `json:"modalidades"`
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

type demografiaMunInfo struct {
	Nome string
	Pop  float64
}

func obterDemografiaPEMap() map[string]demografiaMunInfo {
	out := make(map[string]demografiaMunInfo)
	if !efiscoTabelaExiste("v_demografia") {
		return out
	}
	rows, err := DuckDB.Query("SELECT ibge6_clean, COALESCE(municipio, ''), COALESCE(pop_clean, 0) FROM v_demografia WHERE ibge6_clean IS NOT NULL AND ibge6_clean != ''")
	if err != nil {
		return out
	}
	defer rows.Close()
	for rows.Next() {
		var ibge6, nome string
		var pop float64
		if err := rows.Scan(&ibge6, &nome, &pop); err == nil {
			out[ibge6] = demografiaMunInfo{Nome: nome, Pop: pop}
		}
	}
	return out
}

func classificarEnteMunicipal(razaoSocial, codNatJur, natJur string, isCredorMun bool, modsStr string) string {
	rs := strings.ToUpper(strings.TrimSpace(razaoSocial))
	nj := strings.ToUpper(strings.TrimSpace(natJur))
	cod := strings.TrimSpace(codNatJur)

	if isCredorMun {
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

	if strings.Contains(modsStr, "90") {
		return "Aplicações Diretas Regionalizadas (Mod. 90)"
	}
	if strings.Contains(modsStr, "70") || strings.Contains(rs, "CONSORCIO") || strings.Contains(rs, "CONSÓRCIO") || strings.Contains(nj, "CONSÓRCIO") {
		return "Consórcios Públicos"
	}
	if strings.Contains(modsStr, "50") || strings.HasPrefix(cod, "3") || strings.HasPrefix(cod, "2") ||
		strings.Contains(nj, "ASSOCIA") || strings.Contains(nj, "FUNDA") || strings.Contains(rs, "INSTITUTO") || strings.Contains(rs, "ASSOCIA") {
		return "Entidades Privadas / Sem Fins Lucrativos"
	}
	return "Outros Credores Locais"
}

// PostGastosEstaduaisMapa retorna os totais municipais para o mapa coroplético (is_credor_municipal = TRUE).
func PostGastosEstaduaisMapa(c *gin.Context) {
	if !efiscoTabelaExiste("v_efisco_bridge") || !efiscoTabelaExiste("v_efisco_dim_credor") {
		c.JSON(http.StatusOK, gin.H{"disponivel": false, "municipios": []MunicipioMapaItem{}})
		return
	}

	req := parseGastosEstaduaisRequest(c)

	cacheKey := req.cacheKey("mapa")
	cacheGastosMutex.RLock()
	if cached, ok := cacheGastosData[cacheKey]; ok {
		cacheGastosMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheGastosMutex.RUnlock()

	useLiq := req.hasLiqFilters() && efiscoTabelaExiste("v_efisco_liquidacao")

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
		bridgeMunCTE := fmt.Sprintf(`
			WITH base_mun AS (
				SELECT
					b.*,
					b.ibge6_repasse AS mun_ibge6,
					b.municipio_repasse AS mun_nome,
					COALESCE(d.pessoa_nm_razao_social, b.nu_documento_credor) AS cred_razao,
					COALESCE(d.codigo_natureza_juridica, '') AS cod_nj,
					COALESCE(d.natureza_juridica, '') AS nj,
					COALESCE(d.is_credor_municipal, b.is_credor_municipal) AS cred_is_mun
				FROM v_efisco_bridge b
				LEFT JOIN v_efisco_dim_credor d ON b.id_credor = d.id_credor
				WHERE %s AND b.is_regionalizado = 1 AND b.ibge6_repasse IS NOT NULL AND SUBSTR(b.ibge6_repasse, 1, 2) = '26'
			)
		`, whereSQL)

		// 1. Totais por município (is_regionalizado = 1 em PE, incluindo Mod. 90 hospitalar e Mães de PE)
		qTot := bridgeMunCTE + `
			SELECT
				mun_ibge6,
				ANY_VALUE(NULLIF(mun_nome, '')) AS mun,
				COALESCE(SUM(val_clean), 0) AS valor,
				COUNT(DISTINCT chave_convenio) AS qtd_sub,
				COUNT(DISTINCT id_credor) AS qtd_cred
			FROM base_mun
			GROUP BY mun_ibge6
		`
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
		qMod := bridgeMunCTE + `
			SELECT
				mun_ibge6,
				mod_clean,
				COALESCE(SUM(val_clean), 0) AS valor
			FROM base_mun
			GROUP BY 1, 2
		`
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
		qTop := bridgeMunCTE + `
			, agg AS (
				SELECT
					mun_ibge6,
					id_credor,
					ANY_VALUE(cred_razao) AS razao,
					ANY_VALUE(cod_nj) AS cod_nj,
					ANY_VALUE(nj) AS nj,
					BOOL_OR(cred_is_mun) AS is_mun,
					STRING_AGG(DISTINCT mod_clean, ',') AS mods,
					COALESCE(SUM(val_clean), 0) AS valor
				FROM base_mun
				GROUP BY 1, 2
			),
			ranked AS (
				SELECT *, ROW_NUMBER() OVER (PARTITION BY mun_ibge6 ORDER BY valor DESC) AS rn
				FROM agg
			)
			SELECT mun_ibge6, razao, cod_nj, nj, is_mun, mods, valor
			FROM ranked
			WHERE rn <= 3
			ORDER BY mun_ibge6, valor DESC
		`
		rowsTop, errTop := DuckDB.Query(qTop, args...)
		if errTop == nil {
			defer rowsTop.Close()
			for rowsTop.Next() {
				var ibge6, razao, codNJ, nj, mods string
				var isMun bool
				var val float64
				if err := rowsTop.Scan(&ibge6, &razao, &codNJ, &nj, &isMun, &mods, &val); err == nil {
					if it, ok := munMap[ibge6]; ok {
						it.TopEntes = append(it.TopEntes, EnteResumoSimples{
							RazaoSocial:    razao,
							Categoria:      classificarEnteMunicipal(razao, codNJ, nj, isMun, mods),
							ValorLiquidado: round2(val),
						})
					}
				}
			}
		}
		// 4. Valor de Emendas Parlamentares por município (a partir de v_efisco_liquidacao)
		if efiscoTabelaExiste("v_efisco_liquidacao") {
			whereEm, argsEm := buildEfiscoWhere(req, "l", true, true)
			qMunEm := fmt.Sprintf(`
				WITH dim_doc AS (
					SELECT
						nu_documento_credor,
						COALESCE(NULLIF(ANY_VALUE(ibge6_repasse), ''), ANY_VALUE(ibge6_credor)) AS mun_ibge6
					FROM v_efisco_dim_credor
					WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
					GROUP BY nu_documento_credor
				)
				SELECT
					CASE
						WHEN l.mod_clean = '90' AND TRIM(CAST(l.sg_ugc AS VARCHAR)) IN ('HAM','HBL','HGV','HOF','HR') THEN '261160'
						WHEN l.mod_clean = '90' AND TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'HRA' THEN '260410'
						ELSE d.mun_ibge6
					END AS mun_ibge6,
					COALESCE(SUM(l.val_clean), 0) AS valor_emendas
				FROM v_efisco_liquidacao l
				INNER JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
				WHERE %s
					AND (l.mod_clean != '90' OR TRIM(CAST(l.sg_ugc AS VARCHAR)) IN ('HAM','HBL','HGV','HOF','HR','HRA'))
					AND LOWER(CAST(l.gposubcad_nm AS VARCHAR)) LIKE '%%emenda%%'
				GROUP BY 1
				HAVING mun_ibge6 IS NOT NULL AND SUBSTR(mun_ibge6, 1, 2) = '26'
			`, whereEm)
			rowsEm, errEm := DuckDB.Query(qMunEm, argsEm...)
			if errEm == nil {
				defer rowsEm.Close()
				for rowsEm.Next() {
					var ibge6 string
					var vEm float64
					if err := rowsEm.Scan(&ibge6, &vEm); err == nil {
						if it, ok := munMap[ibge6]; ok {
							it.ValorEmendas = round2(vEm)
						}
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
					COALESCE(NULLIF(ANY_VALUE(ibge6_repasse), ''), ANY_VALUE(ibge6_credor)) AS mun_ibge6,
					COALESCE(NULLIF(ANY_VALUE(municipio_repasse), ''), ANY_VALUE(municipio_credor)) AS mun_nome
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			)
		`
		qTot := dimDedupCTE + fmt.Sprintf(`
			SELECT
				d.mun_ibge6,
				ANY_VALUE(NULLIF(d.mun_nome, '')) AS mun,
				COALESCE(SUM(l.val_clean), 0) AS valor,
				COALESCE(SUM(CASE WHEN LOWER(CAST(l.gposubcad_nm AS VARCHAR)) LIKE '%%emenda%%' THEN l.val_clean ELSE 0 END), 0) AS valor_emendas,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				COUNT(DISTINCT d.id_credor) AS qtd_cred
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s AND l.mod_clean != '90' AND d.mun_ibge6 IS NOT NULL AND SUBSTR(d.mun_ibge6, 1, 2) = '26'
			GROUP BY d.mun_ibge6
		`, whereSQL)
		rows, err := DuckDB.Query(qTot, args...)
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var ibge6 string
				var mun sql.NullString
				var val, vEm float64
				var sub, cred int64
				if err := rows.Scan(&ibge6, &mun, &val, &vEm, &sub, &cred); err == nil {
					it := getOrCreateMun(ibge6, mun.String)
					it.ValorTotal = round2(val)
					it.ValorEmendas = round2(vEm)
					it.QtdSubacoes = sub
					it.QtdCredores = cred
				}
			}
		}

		qMod := dimDedupCTE + fmt.Sprintf(`
			SELECT
				d.mun_ibge6,
				l.mod_clean,
				COALESCE(SUM(l.val_clean), 0) AS valor
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s AND l.mod_clean != '90' AND d.mun_ibge6 IS NOT NULL AND SUBSTR(d.mun_ibge6, 1, 2) = '26'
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

	demMap := obterDemografiaPEMap()
	municipios := make([]MunicipioMapaItem, 0, len(munMap))
	var totalValorMapa float64
	var maxValorMun float64
	var maxValorPerCapita float64
	for _, it := range munMap {
		if dem, ok := demMap[it.IBGE6]; ok {
			if dem.Nome != "" {
				it.Municipio = dem.Nome
			}
			if dem.Pop > 0 {
				it.Populacao = dem.Pop
				it.ValorPerCapita = round2(it.ValorTotal / dem.Pop)
			}
		}
		if it.ValorTotal > 0 && it.ValorEmendas > 0 {
			it.PctEmendas = round2((it.ValorEmendas / it.ValorTotal) * 100)
			if it.PctEmendas > 100 {
				it.PctEmendas = 100
			}
		}
		municipios = append(municipios, *it)
		totalValorMapa += it.ValorTotal
		if it.ValorTotal > maxValorMun {
			maxValorMun = it.ValorTotal
		}
		if it.ValorPerCapita > maxValorPerCapita {
			maxValorPerCapita = it.ValorPerCapita
		}
	}
	sort.Slice(municipios, func(i, j int) bool {
		return municipios[i].ValorTotal > municipios[j].ValorTotal
	})

	res := gin.H{
		"disponivel": true,
		"municipios": municipios,
		"totais_mapa": gin.H{
			"qtd_municipios":       len(municipios),
			"valor_total":          round2(totalValorMapa),
			"max_valor":            round2(maxValorMun),
			"max_valor_per_capita": round2(maxValorPerCapita),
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

	cacheKey := req.cacheKey("mun|" + ibge6)
	cacheGastosMutex.RLock()
	if cached, ok := cacheGastosData[cacheKey]; ok {
		cacheGastosMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheGastosMutex.RUnlock()

	useLiq := req.hasLiqFilters() && efiscoTabelaExiste("v_efisco_liquidacao")

	var nomeMun string
	var totalValor float64
	var totalSubacoes int64
	porMod := []gin.H{}
	credores := []CredorMunicipalDetalhe{}

	if !useLiq {
		whereSQL, args := buildEfiscoWhere(req, "b", true, false)
		argsMun := append(append([]interface{}{}, args...), ibge6)
		bridgeMunCTE := fmt.Sprintf(`
			WITH base_mun AS (
				SELECT
					b.*,
					b.ibge6_repasse AS mun_ibge6,
					b.municipio_repasse AS mun_nome,
					COALESCE(d.nu_documento_credor, b.nu_documento_credor) AS cred_cnpj,
					COALESCE(d.pessoa_nm_razao_social, b.nu_documento_credor) AS cred_razao,
					COALESCE(d.codigo_natureza_juridica, '') AS cod_nj,
					COALESCE(d.natureza_juridica, '') AS nj,
					COALESCE(d.is_credor_municipal, b.is_credor_municipal) AS cred_is_mun
				FROM v_efisco_bridge b
				LEFT JOIN v_efisco_dim_credor d ON b.id_credor = d.id_credor
				WHERE %s AND b.is_regionalizado = 1 AND b.ibge6_repasse IS NOT NULL AND SUBSTR(b.ibge6_repasse, 1, 2) = '26'
			)
		`, whereSQL)

		qMod := bridgeMunCTE + `
			SELECT
				mod_clean,
				COALESCE(SUM(val_clean), 0) AS valor,
				COUNT(DISTINCT chave_convenio) AS qtd_sub,
				ANY_VALUE(NULLIF(mun_nome, '')) AS mun
			FROM base_mun
			WHERE mun_ibge6 = ?
			GROUP BY mod_clean
			ORDER BY valor DESC
		`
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

		qSubTot := bridgeMunCTE + `
			SELECT COUNT(DISTINCT chave_convenio)
			FROM base_mun
			WHERE mun_ibge6 = ?
		`
		_ = DuckDB.QueryRow(qSubTot, argsMun...).Scan(&totalSubacoes)

		qCred := bridgeMunCTE + `
			SELECT
				id_credor,
				ANY_VALUE(cred_cnpj) AS cnpj,
				ANY_VALUE(cred_razao) AS razao,
				ANY_VALUE(cod_nj) AS cod_nj,
				ANY_VALUE(nj) AS nj,
				BOOL_OR(cred_is_mun) AS is_mun,
				COUNT(DISTINCT chave_convenio) AS qtd_sub,
				COALESCE(SUM(val_clean), 0) AS valor,
				STRING_AGG(DISTINCT mod_clean, ',') AS mods
			FROM base_mun
			WHERE mun_ibge6 = ?
			GROUP BY id_credor
			ORDER BY valor DESC
		`
		rowsCred, errCred := DuckDB.Query(qCred, argsMun...)
		if errCred == nil {
			defer rowsCred.Close()
			for rowsCred.Next() {
				var idCred, sub int64
				var cnpj, razao, codNJ, nj, modsStr sql.NullString
				var isMun bool
				var val float64
				if err := rowsCred.Scan(&idCred, &cnpj, &razao, &codNJ, &nj, &isMun, &sub, &val, &modsStr); err == nil {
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
						CategoriaEnte:    classificarEnteMunicipal(razao.String, codNJ.String, nj.String, isMun, modsStr.String),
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
					COALESCE(NULLIF(ANY_VALUE(ibge6_repasse), ''), ANY_VALUE(ibge6_credor)) AS mun_ibge6,
					COALESCE(NULLIF(ANY_VALUE(municipio_repasse), ''), ANY_VALUE(municipio_credor)) AS mun_nome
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
				ANY_VALUE(NULLIF(d.mun_nome, '')) AS mun
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s AND l.mod_clean != '90' AND d.mun_ibge6 = ?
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
				BOOL_OR(d.is_credor_municipal) AS is_mun,
				COUNT(DISTINCT l.chave_convenio) AS qtd_sub,
				COALESCE(SUM(l.val_clean), 0) AS valor,
				STRING_AGG(DISTINCT l.mod_clean, ',') AS mods
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s AND l.mod_clean != '90' AND d.mun_ibge6 = ?
			GROUP BY d.id_credor, d.nu_documento_credor
			ORDER BY valor DESC
		`, whereSQL)
		rowsCred, errCred := DuckDB.Query(qCred, argsMun...)
		if errCred == nil {
			defer rowsCred.Close()
			for rowsCred.Next() {
				var idCred, sub int64
				var cnpj, razao, codNJ, nj, modsStr sql.NullString
				var isMun bool
				var val float64
				if err := rowsCred.Scan(&idCred, &cnpj, &razao, &codNJ, &nj, &isMun, &sub, &val, &modsStr); err == nil {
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
						CategoriaEnte:    classificarEnteMunicipal(razao.String, codNJ.String, nj.String, isMun, modsStr.String),
						QtdSubacoes:      sub,
						ValorLiquidado:   round2(val),
						PctMunicipio:     pct,
						Modalidades:      mods,
					})
				}
			}
		}
	}

	// Emendas Parlamentares no município (total e por CNPJ/credor)
	var valorEmendasMun float64
	emendasPorDoc := make(map[string]float64)
	if efiscoTabelaExiste("v_efisco_liquidacao") {
		whereEm, argsEm := buildEfiscoWhere(req, "l", true, true)
		argsMunEm := append(append([]interface{}{}, argsEm...), ibge6)
		qMunEm := fmt.Sprintf(`
			WITH dim_doc AS (
				SELECT
					nu_documento_credor,
					COALESCE(NULLIF(ANY_VALUE(ibge6_repasse), ''), ANY_VALUE(ibge6_credor)) AS mun_ibge6
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			)
			SELECT
				TRIM(CAST(l.nu_documento_credor AS VARCHAR)) AS doc,
				COALESCE(SUM(l.val_clean), 0) AS valor_emendas
			FROM v_efisco_liquidacao l
			INNER JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
			WHERE %s
				AND l.mod_clean != '90'
				AND d.mun_ibge6 = ?
				AND LOWER(CAST(l.gposubcad_nm AS VARCHAR)) LIKE '%%emenda%%'
			GROUP BY 1
		`, whereEm)
		rowsEm, errEm := DuckDB.Query(qMunEm, argsMunEm...)
		if errEm == nil {
			defer rowsEm.Close()
			for rowsEm.Next() {
				var doc string
				var vEm float64
				if err := rowsEm.Scan(&doc, &vEm); err == nil {
					vRound := round2(vEm)
					emendasPorDoc[doc] = round2(emendasPorDoc[doc] + vRound)
					valorEmendasMun += vEm
				}
			}
		}
	}

	for i := range credores {
		if vEm, ok := emendasPorDoc[credores[i].CNPJ]; ok {
			credores[i].ValorEmendas = vEm
		}
	}

	pctEmendasMun := 0.0
	if totalValor > 0 && valorEmendasMun > 0 {
		pctEmendasMun = round2((valorEmendasMun / totalValor) * 100)
		if pctEmendasMun > 100 {
			pctEmendasMun = 100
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

	demMap := obterDemografiaPEMap()
	var popMun, valorPerCapitaMun float64
	if dem, ok := demMap[ibge6]; ok {
		if dem.Nome != "" {
			nomeMun = dem.Nome
		}
		if dem.Pop > 0 {
			popMun = dem.Pop
			valorPerCapitaMun = round2(totalValor / dem.Pop)
		}
	}

	res := gin.H{
		"disponivel":        true,
		"ibge6":             ibge6,
		"municipio":         nomeMun,
		"populacao":         popMun,
		"valor_total":       round2(totalValor),
		"valor_per_capita":  valorPerCapitaMun,
		"valor_emendas":     round2(valorEmendasMun),
		"pct_emendas":       pctEmendasMun,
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

// PostGastosEstaduaisDetalhamento retorna a lista analítica paginada de liquidações.
func PostGastosEstaduaisDetalhamento(c *gin.Context) {
	if !efiscoTabelaExiste("v_efisco_liquidacao") {
		c.JSON(http.StatusOK, gin.H{"disponivel": false, "total_registros": 0, "itens": []DetalhamentoItem{}})
		return
	}

	req := parseGastosEstaduaisRequest(c)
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

// PostGastosEstaduaisEfeitoEconomico retorna o MVP de análise econômica (retenção em PE vs. vazamento fora de PE).
func PostGastosEstaduaisEfeitoEconomico(c *gin.Context) {
	if !efiscoTabelaExiste("v_efisco_bridge") {
		c.JSON(http.StatusOK, gin.H{"disponivel": false})
		return
	}

	req := parseGastosEstaduaisRequest(c)
	cacheKey := req.cacheKey("efeito_econ")
	cacheGastosMutex.RLock()
	if cached, ok := cacheGastosData[cacheKey]; ok {
		cacheGastosMutex.RUnlock()
		c.JSON(http.StatusOK, cached)
		return
	}
	cacheGastosMutex.RUnlock()

	useLiq := req.hasLiqFilters() && efiscoTabelaExiste("v_efisco_liquidacao")

	var baseCTE string
	var baseArgs []interface{}
	if !useLiq {
		whereSQL, args := buildEfiscoWhere(req, "b", true, false)
		baseArgs = args
		baseCTE = fmt.Sprintf(`
			WITH base_econ AS (
				SELECT
					b.val_clean,
					b.chave_convenio,
					CAST(b.id_credor AS VARCHAR) AS cred_key,
					b.mod_clean,
					b.origem_estabelecimento,
					b.uf_credor_clean,
					b.municipio_credor,
					b.criterio_regionalizacao
				FROM v_efisco_bridge b
				WHERE %s
			)
		`, whereSQL)
	} else {
		whereSQL, args := buildEfiscoWhere(req, "l", true, true)
		baseArgs = args
		baseCTE = fmt.Sprintf(`
			WITH dim_doc AS (
				SELECT
					nu_documento_credor,
					ANY_VALUE(uf_credor_clean) AS uf_credor_clean,
					ANY_VALUE(municipio_credor) AS municipio_credor
				FROM v_efisco_dim_credor
				WHERE nu_documento_credor IS NOT NULL AND nu_documento_credor != ''
				GROUP BY nu_documento_credor
			),
			bridge_crit AS (
				SELECT
					chave_convenio,
					ano_clean,
					mod_clean,
					ANY_VALUE(criterio_regionalizacao) AS criterio_regionalizacao
				FROM v_efisco_bridge
				WHERE is_regionalizado = 1 AND criterio_regionalizacao IS NOT NULL AND criterio_regionalizacao != ''
				GROUP BY chave_convenio, ano_clean, mod_clean
			),
			base_econ AS (
				SELECT
					l.val_clean,
					l.chave_convenio,
					COALESCE(NULLIF(TRIM(CAST(l.nu_documento_credor AS VARCHAR)), ''), CAST(ROW_NUMBER() OVER () AS VARCHAR)) AS cred_key,
					l.mod_clean,
					CASE
						WHEN d.uf_credor_clean = 'PE' THEN 'PE'
						WHEN d.uf_credor_clean IS NOT NULL AND d.uf_credor_clean != '' AND d.uf_credor_clean != 'NONE' THEN 'Fora de PE'
						ELSE 'Não identificado'
					END AS origem_estabelecimento,
					COALESCE(d.uf_credor_clean, '') AS uf_credor_clean,
					COALESCE(d.municipio_credor, '') AS municipio_credor,
					CASE
						WHEN l.mod_clean != '90' THEN 'Transferência'
						WHEN bc.criterio_regionalizacao IS NOT NULL THEN bc.criterio_regionalizacao
						WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) IN ('HAM','HBL','HGV','HOF','HR','HRA') THEN 'UG Hospitalar'
						WHEN CAST(l.chave_convenio AS VARCHAR) = '4731-2335' THEN 'Rateio Mães PE'
						WHEN TRIM(CAST(l.sg_ugc AS VARCHAR)) = 'CTM' THEN 'Rateio O-D CTM'
						WHEN CAST(l.chave_convenio AS VARCHAR) = '4094-0348' THEN 'Rateio Chapéu de Palha'
						ELSE 'Sede CNPJ (não regionalizado)'
					END AS criterio_regionalizacao
				FROM v_efisco_liquidacao l
				LEFT JOIN dim_doc d ON TRIM(CAST(l.nu_documento_credor AS VARCHAR)) = d.nu_documento_credor
				LEFT JOIN bridge_crit bc ON CAST(l.chave_convenio AS VARCHAR) = bc.chave_convenio AND l.ano_clean = bc.ano_clean AND l.mod_clean = bc.mod_clean
				WHERE %s
			)
		`, whereSQL)
	}

	// 1. Resumo por origem_estabelecimento
	type origAgg struct {
		Credores int64
		Subacoes int64
		Valor    float64
	}
	origMap := map[string]origAgg{}
	var totalVal float64
	rowsOrig, errOrig := DuckDB.Query(baseCTE+`
		SELECT
			origem_estabelecimento,
			COUNT(DISTINCT cred_key),
			COUNT(DISTINCT chave_convenio),
			COALESCE(SUM(val_clean), 0)
		FROM base_econ
		GROUP BY 1
	`, baseArgs...)
	if errOrig == nil {
		defer rowsOrig.Close()
		for rowsOrig.Next() {
			var orig string
			var cred, sub int64
			var val float64
			if err := rowsOrig.Scan(&orig, &cred, &sub, &val); err == nil {
				origMap[orig] = origAgg{Credores: cred, Subacoes: sub, Valor: val}
				totalVal += val
			}
		}
	}

	resumoOrigem := make([]gin.H, 0, 3)
	for _, k := range []string{"PE", "Fora de PE", "Não identificado"} {
		st := origMap[k]
		pct := 0.0
		if totalVal > 0 {
			pct = round2((st.Valor / totalVal) * 100)
		}
		resumoOrigem = append(resumoOrigem, gin.H{
			"origem":          k,
			"qtd_credores":    st.Credores,
			"qtd_subacoes":    st.Subacoes,
			"valor_liquidado": round2(st.Valor),
			"pct_valor":       pct,
		})
	}

	// 2. Quebra por Modalidade
	porMod := []gin.H{}
	rowsMod, errMod := DuckDB.Query(baseCTE+`
		SELECT
			mod_clean,
			COALESCE(SUM(CASE WHEN origem_estabelecimento = 'PE' THEN val_clean ELSE 0 END), 0) AS v_pe,
			COALESCE(SUM(CASE WHEN origem_estabelecimento = 'Fora de PE' THEN val_clean ELSE 0 END), 0) AS v_fora,
			COALESCE(SUM(CASE WHEN origem_estabelecimento NOT IN ('PE', 'Fora de PE') THEN val_clean ELSE 0 END), 0) AS v_ni
		FROM base_econ
		GROUP BY 1
		ORDER BY 1 ASC
	`, baseArgs...)
	if errMod == nil {
		defer rowsMod.Close()
		for rowsMod.Next() {
			var mod string
			var vPE, vFora, vNI float64
			if err := rowsMod.Scan(&mod, &vPE, &vFora, &vNI); err == nil {
				totM := vPE + vFora + vNI
				pctPE := 0.0
				if totM > 0 {
					pctPE = round2((vPE / totM) * 100)
				}
				porMod = append(porMod, gin.H{
					"modalidade":      mod,
					"valor_pe":        round2(vPE),
					"valor_fora_pe":   round2(vFora),
					"valor_nao_ident": round2(vNI),
					"pct_pe":          pctPE,
				})
			}
		}
	}

	// 3. Cruzamento Critério de Regionalização x Origem do Estabelecimento
	porCriterio := []gin.H{}
	rowsCrit, errCrit := DuckDB.Query(baseCTE+`
		SELECT
			criterio_regionalizacao,
			COALESCE(SUM(CASE WHEN origem_estabelecimento = 'PE' THEN val_clean ELSE 0 END), 0) AS v_pe,
			COALESCE(SUM(CASE WHEN origem_estabelecimento = 'Fora de PE' THEN val_clean ELSE 0 END), 0) AS v_fora,
			COALESCE(SUM(CASE WHEN origem_estabelecimento NOT IN ('PE', 'Fora de PE') THEN val_clean ELSE 0 END), 0) AS v_ni
		FROM base_econ
		GROUP BY 1
		ORDER BY (v_pe + v_fora + v_ni) DESC
	`, baseArgs...)
	if errCrit == nil {
		defer rowsCrit.Close()
		for rowsCrit.Next() {
			var crit string
			var vPE, vFora, vNI float64
			if err := rowsCrit.Scan(&crit, &vPE, &vFora, &vNI); err == nil {
				totC := vPE + vFora + vNI
				pctPE := 0.0
				if totC > 0 {
					pctPE = round2((vPE / totC) * 100)
				}
				porCriterio = append(porCriterio, gin.H{
					"criterio":        crit,
					"valor_pe":        round2(vPE),
					"valor_fora_pe":   round2(vFora),
					"valor_nao_ident": round2(vNI),
					"valor_total":     round2(totC),
					"pct_pe":          pctPE,
				})
			}
		}
	}

	// 4. Top UFs fora de PE
	topUFsFora := []gin.H{}
	rowsUF, errUF := DuckDB.Query(baseCTE+`
		SELECT
			COALESCE(NULLIF(TRIM(CAST(uf_credor_clean AS VARCHAR)), ''), 'N/I') AS uf,
			COUNT(DISTINCT cred_key) AS qtd_cred,
			COALESCE(SUM(val_clean), 0) AS valor
		FROM base_econ
		WHERE origem_estabelecimento = 'Fora de PE'
		GROUP BY 1
		ORDER BY 3 DESC
		LIMIT 10
	`, baseArgs...)
	if errUF != nil {
		log.Printf("⚠️ [Gastos Estaduais] Erro em top_ufs_fora: %v", errUF)
	} else {
		for rowsUF.Next() {
			var uf sql.NullString
			var cred int64
			var val float64
			if err := rowsUF.Scan(&uf, &cred, &val); err != nil {
				log.Printf("⚠️ [Gastos Estaduais] Erro ao ler linha de top_ufs_fora: %v", err)
				continue
			}
			ufStr := strings.ToUpper(strings.TrimSpace(uf.String))
			if ufStr == "" || ufStr == "NONE" {
				ufStr = "N/I"
			}
			pct := 0.0
			if totalVal > 0 {
				pct = round2((val / totalVal) * 100)
			}
			topUFsFora = append(topUFsFora, gin.H{
				"uf":              ufStr,
				"qtd_credores":    cred,
				"valor_liquidado": round2(val),
				"pct_valor":       pct,
			})
		}
		if err := rowsUF.Err(); err != nil {
			log.Printf("⚠️ [Gastos Estaduais] Erro ao iterar top_ufs_fora: %v", err)
		}
		_ = rowsUF.Close()
	}

	// 5. Top Municípios-Sede de Fornecedores em PE
	topMunPE := []gin.H{}
	rowsMP, errMP := DuckDB.Query(baseCTE+`
		SELECT
			COALESCE(NULLIF(TRIM(CAST(municipio_credor AS VARCHAR)), ''), 'Não Informado') AS mun,
			COUNT(DISTINCT cred_key) AS qtd_cred,
			COALESCE(SUM(val_clean), 0) AS valor
		FROM base_econ
		WHERE origem_estabelecimento = 'PE'
		GROUP BY 1
		ORDER BY 3 DESC
		LIMIT 10
	`, baseArgs...)
	if errMP != nil {
		log.Printf("⚠️ [Gastos Estaduais] Erro em top_municipios_pe: %v", errMP)
	} else {
		for rowsMP.Next() {
			var mun sql.NullString
			var cred int64
			var val float64
			if err := rowsMP.Scan(&mun, &cred, &val); err != nil {
				log.Printf("⚠️ [Gastos Estaduais] Erro ao ler linha de top_municipios_pe: %v", err)
				continue
			}
			pct := 0.0
			if totalVal > 0 {
				pct = round2((val / totalVal) * 100)
			}
			topMunPE = append(topMunPE, gin.H{
				"municipio":       mun.String,
				"qtd_credores":    cred,
				"valor_liquidado": round2(val),
				"pct_valor":       pct,
			})
		}
		if err := rowsMP.Err(); err != nil {
			log.Printf("⚠️ [Gastos Estaduais] Erro ao iterar top_municipios_pe: %v", err)
		}
		_ = rowsMP.Close()
	}

	res := gin.H{
		"disponivel":        true,
		"valor_total":       round2(totalVal),
		"resumo_origem":     resumoOrigem,
		"por_modalidade":    porMod,
		"por_criterio":      porCriterio,
		"top_ufs_fora":      topUFsFora,
		"top_municipios_pe": topMunPE,
	}

	cacheGastosMutex.Lock()
	cacheGastosData[cacheKey] = res
	cacheGastosMutex.Unlock()

	c.JSON(http.StatusOK, res)
}
