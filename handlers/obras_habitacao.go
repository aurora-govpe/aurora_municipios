package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

// Módulo Obras & Habitação (camada Gold aditiva):
// - MCMV Projetos (deduplicado por operation_code) e Financiamento agregado (summary)
// - CNO (popular, mercado uni/multifamiliar, não residencial; área winsorizada)
// - ObrasGov (infraestrutura federal e recorte habitacional; filtro anti-empilhamento Recife)
// - PERPART / REURB (regularização fundiária; aviso de baixa completude espacial)
// - Painel H3 res 8 unificado (114.336 hex × 72 colunas, enriquecido com Censo 2022: 3 quintis pe/rd/mun, FCU, rural, vias)
// - Qualidade habitacional municipal Censo 2022 (df_censo2022_qualidade_hab_mun_pe.parquet)
//
// Regra obrigatória: NUNCA somar fontes sobrepostas (CNO captura ~79–89% de MCMV/SEHAB/CEHAB).

var (
	obrasHabMu         sync.RWMutex
	obrasHabDisponivel = make(map[string]bool)
	obrasHabCols       = make(map[string]map[string]bool)
	obrasHabResumoCache = make(map[string][]byte)
)

type obraHabSpec struct {
	table string
	file  string
}

var obrasHabSpecs = []obraHabSpec{
	{"v_mcmv_projects", "df_mcmv_projects_pe.parquet"},
	{"v_mcmv_fin_summary", "df_mcmv_financing_summary_pe.parquet"},
	{"v_cno_pe", "df_cno_pe.parquet"},
	{"v_cno_areas_pe", "df_cno_areas_pe.parquet"},
	{"v_cno_cnaes_pe", "df_cno_cnaes_pe.parquet"},
	{"v_obrasgov_pe", "df_obrasgov_pe.parquet"},
	{"v_obrasgov_exec", "df_obrasgov_execucao_pe.parquet"},
	{"v_obrasgov_emp", "df_obrasgov_empenhos_pe.parquet"},
	{"v_perpart_pe", "df_perpart_pe.parquet"},
	{"v_painel_obras_h3", "df_painel_obras_h3_res8_pe.parquet"},
	{"v_censo_qualidade_hab_mun", "df_censo2022_qualidade_hab_mun_pe.parquet"},
	{"v_sehab_hab", "df_habitacao.parquet"},
	{"v_hab_h3_pontos", "habitacao_h3_pontos.parquet"},
	{"v_cehab_obras", "df_obras.parquet"},
}

// InitObrasHabitacaoData carrega de forma opcional e resiliente as bases de Obras & Habitação.
// Não interrompe o boot caso algum Parquet ainda não esteja presente no volume de dados.
func InitObrasHabitacaoData(db *sql.DB) {
	if db == nil {
		return
	}
	obrasHabMu.Lock()

	obrasHabDisponivel = make(map[string]bool, len(obrasHabSpecs))
	obrasHabCols = make(map[string]map[string]bool, len(obrasHabSpecs))
	obrasHabResumoCache = make(map[string][]byte)

	carregadas := 0
	for _, sp := range obrasHabSpecs {
		path, ok := resolveParquetPath(sp.file)
		if !ok {
			log.Printf("ℹ️ [Obras & Hab.] Parquet opcional ausente: %s", sp.file)
			continue
		}
		escaped := strings.ReplaceAll(path, "'", "''")
		query := fmt.Sprintf("CREATE OR REPLACE TABLE %s AS SELECT * FROM read_parquet('%s')", sp.table, escaped)
		if _, err := db.Exec(query); err != nil {
			log.Printf("⚠️ [Obras & Hab.] Erro ao carregar %s (%s): %v", sp.table, sp.file, err)
			continue
		}
		cols := map[string]bool{}
		if rows, err := db.Query("SELECT * FROM " + sp.table + " LIMIT 0"); err == nil {
			if names, errCols := rows.Columns(); errCols == nil {
				for _, name := range names {
					cols[strings.ToLower(strings.TrimSpace(name))] = true
				}
			}
			rows.Close()
		} else {
			log.Printf("⚠️ [Obras & Hab.] Erro ao listar colunas de %s: %v", sp.table, err)
		}
		obrasHabDisponivel[sp.table] = true
		obrasHabCols[sp.table] = cols
		carregadas++

		// Índices em colunas-chave quando presentes
		for _, idxCol := range []string{"ibge6", "ibge7", "id_hex", "cno", "id_projeto_investimento", "operation_code"} {
			if cols[idxCol] {
				idxSQL := fmt.Sprintf("CREATE INDEX IF NOT EXISTS idx_%s_%s ON %s (%s)", sp.table, idxCol, sp.table, idxCol)
				_, _ = db.Exec(idxSQL)
			}
		}
		log.Printf("✅ [Obras & Hab.] Tabela %s carregada (%d colunas).", sp.table, len(cols))
	}

	// View deduplicada de MCMV Projetos por operation_code (quando não nulo/vazio)
	if obrasHabDisponivel["v_mcmv_projects"] && obrasHabCols["v_mcmv_projects"]["operation_code"] {
		dedupSQL := `
			CREATE OR REPLACE VIEW v_mcmv_projects_dedup AS
			WITH base AS (
				SELECT *,
					NULLIF(TRIM(CAST(operation_code AS VARCHAR)), '') AS op_code_clean,
					ROW_NUMBER() OVER (
						PARTITION BY NULLIF(TRIM(CAST(operation_code AS VARCHAR)), '')
						ORDER BY 1
					) AS _rn
				FROM v_mcmv_projects
			)
			SELECT * EXCLUDE (op_code_clean, _rn)
			FROM base
			WHERE op_code_clean IS NULL OR _rn = 1
		`
		if _, err := db.Exec(dedupSQL); err != nil {
			log.Printf("⚠️ [Obras & Hab.] Aviso ao criar v_mcmv_projects_dedup: %v", err)
			_, _ = db.Exec("CREATE OR REPLACE VIEW v_mcmv_projects_dedup AS SELECT * FROM v_mcmv_projects")
		}
	}

	log.Printf("ℹ️ [Obras & Hab.] Inicialização concluída: %d/%d tabelas disponíveis.", carregadas, len(obrasHabSpecs))
	for _, t := range []string{"v_mcmv_projects", "v_mcmv_fin_summary", "v_cno_pe", "v_cno_areas_pe", "v_cno_cnaes_pe", "v_obrasgov_pe", "v_obrasgov_exec", "v_obrasgov_emp", "v_perpart_pe"} {
		if obrasHabDisponivel[t] {
			colList := make([]string, 0, len(obrasHabCols[t]))
			for k := range obrasHabCols[t] {
				colList = append(colList, k)
			}
			sort.Strings(colList)
			log.Printf("🔎 [Obras & Hab.] Colunas %s: %s", t, strings.Join(colList, ", "))
		}
	}
	// Libera o mutex ANTES de chamar helpers que fazem RLock() (evita deadlock!)
	obrasHabMu.Unlock()

	cnoCfg := ohResolverFonteCNO()
	log.Printf("🔎 [Obras & Hab.] Detecção CNO: fonte=%s dest=%q cat=%q area=%q cnae=%q ano=%q",
		cnoCfg.fonte, cnoCfg.destCol, cnoCfg.catCol, cnoCfg.areaCol, ohColCNAE(), ohColAnoCNO())
	log.Printf("🔎 [Obras & Hab.] Detecção ObrasGov: valor=%q ano=%q | MCMV ano=%q | MCMV Fin ano=%q",
		ohColValorObrasGov(), ohColAnoObrasGov(), ohColAnoMCMV(), ohColAnoMCMVFin())
}

func ohTemTabela(table string) bool {
	obrasHabMu.RLock()
	defer obrasHabMu.RUnlock()
	return obrasHabDisponivel[table]
}

func ohTemCol(table, col string) bool {
	obrasHabMu.RLock()
	defer obrasHabMu.RUnlock()
	return obrasHabCols[table][strings.ToLower(col)]
}

func ohPrimeiraCol(table string, candidatas ...string) string {
	obrasHabMu.RLock()
	defer obrasHabMu.RUnlock()
	cols := obrasHabCols[table]
	for _, c := range candidatas {
		if cols[strings.ToLower(c)] {
			return c
		}
	}
	return ""
}

func ohExprIBGE6Alias(table, alias string) string {
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	if c := ohPrimeiraCol(table, "ibge6", "cod_ibge6"); c != "" {
		return fmt.Sprintf("SUBSTR(TRIM(CAST(%s%s AS VARCHAR)), 1, 6)", prefix, c)
	}
	if c := ohPrimeiraCol(table, "ibge7", "cod_ibge", "id_municipio", "codigo_municipio", "cod_mun", "codigo_ibge", "ibge"); c != "" {
		return fmt.Sprintf("SUBSTR(TRIM(CAST(%s%s AS VARCHAR)), 1, 6)", prefix, c)
	}
	return "''"
}

func ohExprIBGE6(table string) string {
	return ohExprIBGE6Alias(table, "")
}

func ohExprLatLngAlias(table, alias string) (string, string) {
	lat := ohPrimeiraCol(table, "lat", "latitude")
	lng := ohPrimeiraCol(table, "lng", "lon", "long", "longitude")
	if lat == "" || lng == "" {
		return "", ""
	}
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	return fmt.Sprintf("TRY_CAST(%s%s AS DOUBLE)", prefix, lat), fmt.Sprintf("TRY_CAST(%s%s AS DOUBLE)", prefix, lng)
}

func ohExprLatLng(table string) (string, string) {
	return ohExprLatLngAlias(table, "")
}

func ohFiltroGeoValidoAlias(table, alias string) string {
	latE, lngE := ohExprLatLngAlias(table, alias)
	if latE == "" || lngE == "" {
		return "1=0"
	}
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	partes := []string{
		latE + " IS NOT NULL",
		lngE + " IS NOT NULL",
		latE + " BETWEEN -11.0 AND -6.0",
		lngE + " BETWEEN -42.0 AND -31.5",
	}
	if gs := ohPrimeiraCol(table, "geo_source"); gs != "" {
		partes = append(partes, fmt.Sprintf("LOWER(TRIM(COALESCE(CAST(%s%s AS VARCHAR), ''))) NOT IN ('centroide_municipio', 'sem_coord')", prefix, gs))
	}
	return strings.Join(partes, " AND ")
}

func ohFiltroGeoValido(table string) string {
	return ohFiltroGeoValidoAlias(table, "")
}

func ohParseBbox(bboxStr string) (west, south, east, north float64, ok bool) {
	partes := strings.Split(strings.TrimSpace(bboxStr), ",")
	if len(partes) != 4 {
		return 0, 0, 0, 0, false
	}
	vals := make([]float64, 4)
	for i := 0; i < 4; i++ {
		v, err := strconv.ParseFloat(strings.TrimSpace(partes[i]), 64)
		if err != nil || math.IsNaN(v) || math.IsInf(v, 0) {
			return 0, 0, 0, 0, false
		}
		vals[i] = v
	}
	w, s, e, n := vals[0], vals[1], vals[2], vals[3]
	if w > e {
		w, e = e, w
	}
	if s > n {
		s, n = n, s
	}
	return w, s, e, n, true
}

func ohSortedCols(table string) []string {
	obrasHabMu.RLock()
	defer obrasHabMu.RUnlock()
	cols := obrasHabCols[table]
	names := make([]string, 0, len(cols))
	for name := range cols {
		names = append(names, name)
	}
	sort.Strings(names)
	return names
}

func ohFiltroObrasGovRecife(table string) string {
	latE, lngE := ohExprLatLng(table)
	if latE == "" || lngE == "" {
		return "1=1"
	}
	// Regra obrigatória: remove empilhamento de 1.698 linhas genéricas no centro do Recife
	return fmt.Sprintf("NOT (ABS(%s - (-8.05389)) < 0.00025 AND ABS(%s - (-34.88111)) < 0.00025)", latE, lngE)
}

func ohLikeAny(expr string, termos ...string) string {
	conds := make([]string, 0, len(termos))
	for _, t := range termos {
		conds = append(conds, fmt.Sprintf("%s LIKE '%%%s%%'", expr, t))
	}
	return "(" + strings.Join(conds, " OR ") + ")"
}

func ohRegexObrasGovHabAlias(table, alias string) string {
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	partes := []string{}
	for _, c := range []string{"eixo", "tipo_obra", "desc_nome", "nome"} {
		if ohTemCol(table, c) {
			partes = append(partes, fmt.Sprintf("COALESCE(CAST(%s%s AS VARCHAR), '')", prefix, c))
		}
	}
	if len(partes) == 0 {
		return "FALSE"
	}
	expr := "LOWER(" + strings.Join(partes, " || ' ' || ") + ")"
	return ohLikeAny(expr, "habita", "moradia", "minha casa", "residencial", "mcmv")
}

func ohRegexObrasGovHab(table string) string {
	return ohRegexObrasGovHabAlias(table, "")
}

func ohRegexCehabHab(table string) string {
	partes := []string{}
	for _, c := range []string{"produto", "iniciativa_estrategica", "iniciativa_resumida"} {
		if ohTemCol(table, c) {
			partes = append(partes, fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), '')", c))
		}
	}
	if len(partes) == 0 {
		return "FALSE"
	}
	expr := "LOWER(" + strings.Join(partes, " || ' ' || ") + ")"
	return "(" + ohLikeAny(expr, "habita", "residencial", "moradia", "casa", "apartamento") +
		" OR (' ' || " + expr + " || ' ') LIKE '% uh %')"
}

func ohNumBR(col string) string {
	s := fmt.Sprintf("TRIM(REPLACE(REPLACE(CAST(%s AS VARCHAR), 'R$', ''), ' ', ''))", col)
	return fmt.Sprintf("COALESCE(TRY_CAST(%s AS DOUBLE), TRY_CAST(REPLACE(REPLACE(%s, '.', ''), ',', '.') AS DOUBLE), 0)", col, s)
}

func ohDetectarColValor(table string, candidatas ...string) string {
	if c := ohPrimeiraCol(table, candidatas...); c != "" {
		return c
	}
	names := ohSortedCols(table)
	ignorar := []string{"pago", "empenh", "liquid", "restos", "contrapartida", "repasse"}
	ehIgnorado := func(n string) bool {
		for _, tok := range ignorar {
			if strings.Contains(n, tok) {
				return true
			}
		}
		return false
	}
	padroes := []string{"valor_investimento", "investimento_prev", "valor_previsto", "vl_invest", "vl_prev", "investimento", "valor_total", "orcamento", "valor", "amount"}
	for _, p := range padroes {
		for _, name := range names {
			if strings.Contains(name, p) && !ehIgnorado(name) {
				return name
			}
		}
	}
	return ""
}

func ohBoolExpr(col string) string {
	return fmt.Sprintf("LOWER(TRIM(COALESCE(CAST(%s AS VARCHAR), ''))) IN ('1', 'true', 't', 'sim', 'yes')", col)
}

// ohQuintilIntExpr converte 1..5, 1.0..5.0 ou "Q1".."Q5" para inteiro 1..5 com segurança.
func ohQuintilIntExpr(col string) string {
	return fmt.Sprintf("CAST(TRY_CAST(NULLIF(REPLACE(UPPER(TRIM(CAST(%s AS VARCHAR))), 'Q', ''), '') AS DOUBLE) AS INTEGER)", col)
}

// ohDetectarColAno encontra a coluna de ano/data de forma determinística, evitando datas de metadado/carga.
func ohDetectarColAno(table string, candidatas ...string) string {
	if c := ohPrimeiraCol(table, candidatas...); c != "" {
		return c
	}
	names := ohSortedCols(table)
	ignorar := []string{"extracao", "carga", "ingest", "snapshot", "atualiz", "updated", "created", "referencia", "situacao", "status", "publica", "coleta", "download", "validade"}
	ehIgnorado := func(n string) bool {
		for _, tok := range ignorar {
			if strings.Contains(n, tok) {
				return true
			}
		}
		return false
	}
	padroes := []string{"ano_mes", "year_month", "ano_inicio", "start_year", "start_date", "data_inicio", "data_de_inicio", "dt_inicio", "data_inicial", "inicio_obra", "compet", "contract_date", "signature_date", "data_contrat", "registration_date", "data_registro", "dt_registro", "data_abertura", "ano", "year", "data_cadastro", "dt_cad", "date"}
	for _, p := range padroes {
		for _, name := range names {
			if strings.Contains(name, p) && !ehIgnorado(name) {
				return name
			}
		}
	}
	return ""
}

func ohColAnoMCMV() string {
	return ohDetectarColAno("v_mcmv_projects", "contract_date", "year", "ano", "contract_year", "ano_contratacao", "signature_date", "data_contratacao")
}

func ohColAnoMCMVFin() string {
	return ohDetectarColAno("v_mcmv_fin_summary", "contract_year", "ano", "year", "ano_mes", "year_month", "competencia")
}

func ohColAnoCNO() string {
	return ohDetectarColAno("v_cno_pe", "start_date", "ano", "year", "start_year", "ano_inicio", "data_inicio", "data_de_inicio", "dt_inicio", "data_inicio_obra", "data_inicio_atividade", "inicio_obra", "registration_date", "data_registro", "dt_registro", "data_abertura")
}

func ohColAnoObrasGov() string {
	return ohDetectarColAno("v_obrasgov_pe", "ano_cadastro", "dt_inicial_efetiva", "dt_inicial_prevista", "dt_cadastro", "ano", "year", "data_inicial_efetiva", "data_inicial_prevista", "data_cadastro", "data_inicio")
}

func ohColValorObrasGov() string {
	return ohDetectarColValor("v_obrasgov_pe", "valor_investimento_previsto", "valor_previsto", "investimento_previsto", "valor_total_previsto", "vl_investimento_previsto", "vl_previsto", "vl_investimento", "valor_total")
}

func ohColCNAE() string {
	if !ohTemTabela("v_cno_cnaes_pe") || !ohTemCol("v_cno_cnaes_pe", "cno") {
		return ""
	}
	if c := ohPrimeiraCol("v_cno_cnaes_pe", "cnae", "cnae_code", "cod_cnae", "codigo_cnae", "cnae_fiscal", "codigo_cnae_principal"); c != "" {
		return c
	}
	for _, name := range ohSortedCols("v_cno_cnaes_pe") {
		if strings.Contains(name, "cnae") && !strings.Contains(name, "desc") && !strings.Contains(name, "nome") && !strings.Contains(name, "titulo") {
			return name
		}
	}
	return ""
}

func ohMCMVNomalizarAgenteExpr(alias string) string {
	prefix := ""
	if alias != "" {
		prefix = alias + "."
	}
	col := ohPrimeiraCol("v_mcmv_projects", "financial_agent", "agente_financeiro")
	if col == "" {
		return "'Não informado'"
	}
	expr := fmt.Sprintf("LOWER(COALESCE(CAST(%s%s AS VARCHAR), ''))", prefix, col)
	return fmt.Sprintf(`CASE
		WHEN %s LIKE '%%caixa%%' OR %s LIKE '%%cef%%' THEN 'CAIXA'
		WHEN %s LIKE '%%cehab%%' OR %s LIKE '%%companhia estadual de habita%%' THEN 'CEHAB/PE'
		ELSE 'Outros'
	END`, expr, expr, expr, expr)
}

type ohCNOConfig struct {
	fonte      string // "v_cno_pe", "v_cno_pe+v_cno_areas_pe", "v_painel_obras_h3", ""
	destTable  string
	destAlias  string
	destCol    string
	catCol     string
	areaCol    string
	areaIsRaw  bool
	usaJoin    bool
	joinAreas  bool
}

func ohResolverFonteCNO() ohCNOConfig {
	destCands := []string{"destination", "destinacao", "destinacao_principal", "main_destination", "tipo_destinacao", "destinacao_obra"}
	catCands := []string{"construction_category", "categoria_construcao", "tipo_intervencao"}
	areaWinsCands := []string{"cno_area_m2_wins", "area_m2_wins", "area_wins", "area_winsorizada"}
	temAreas := ohTemTabela("v_cno_areas_pe") && ohTemCol("v_cno_areas_pe", "cno")
	areaCol := ""
	areaIsRaw := false
	catCol := ""
	if temAreas {
		catCol = ohPrimeiraCol("v_cno_areas_pe", catCands...)
		areaCol = ohPrimeiraCol("v_cno_areas_pe", areaWinsCands...)
		if areaCol == "" && ohTemCol("v_cno_areas_pe", "area") {
			areaCol = "area"
			areaIsRaw = true
		}
	}
	if ohTemTabela("v_cno_pe") {
		if dc := ohPrimeiraCol("v_cno_pe", destCands...); dc != "" {
			if catCol == "" {
				catCol = ohPrimeiraCol("v_cno_pe", catCands...)
			}
			return ohCNOConfig{
				fonte:     "v_cno_pe",
				destTable: "v_cno_pe",
				destAlias: "c",
				destCol:   dc,
				catCol:    catCol,
				areaCol:   areaCol,
				areaIsRaw: areaIsRaw,
				usaJoin:   false,
				joinAreas: temAreas && ohTemCol("v_cno_pe", "cno") && areaCol != "",
			}
		}
		if temAreas && ohTemCol("v_cno_pe", "cno") {
			if dc := ohPrimeiraCol("v_cno_areas_pe", destCands...); dc != "" {
				return ohCNOConfig{
					fonte:     "v_cno_pe+v_cno_areas_pe",
					destTable: "v_cno_areas_pe",
					destAlias: "a",
					destCol:   dc,
					catCol:    catCol,
					areaCol:   areaCol,
					areaIsRaw: areaIsRaw,
					usaJoin:   true,
					joinAreas: true,
				}
			}
		}
	}
	if ohTemTabela("v_painel_obras_h3") {
		return ohCNOConfig{fonte: "v_painel_obras_h3"}
	}
	return ohCNOConfig{}
}

func ohCNOAreaExpr(cfg ohCNOConfig) string {
	if cfg.areaCol == "" {
		return "0"
	}
	raw := ohNumBR("a." + cfg.areaCol)
	if cfg.areaIsRaw {
		// Regra obrigatória: nunca somar área crua (outlier de 187 km² em cno = 900182606671)
		return fmt.Sprintf("LEAST(GREATEST(%s, 0), 100000.0)", raw)
	}
	return raw
}

func ohCNOCatExpr(cfg ohCNOConfig) string {
	if cfg.catCol == "" {
		return ""
	}
	return fmt.Sprintf("LOWER(TRIM(CAST(%s.%s AS VARCHAR)))", cfg.destAlias, cfg.catCol)
}

func ohCNOCatCondPermitidas(cfg ohCNOConfig) string {
	catExpr := ohCNOCatExpr(cfg)
	if catExpr == "" {
		return "1=1"
	}
	// Apenas Obra Nova, Existente e Reforma (exclui Acréscimo e Demolição)
	return catExpr + " IN ('obra nova', 'existente', 'reforma')"
}

func ohCNODestExpr(cfg ohCNOConfig) string {
	return fmt.Sprintf("LOWER(TRIM(CAST(%s.%s AS VARCHAR)))", cfg.destAlias, cfg.destCol)
}

func ohCNOKeyExpr(cfg ohCNOConfig) string {
	if cfg.usaJoin || ohTemCol("v_cno_pe", "cno") {
		return "NULLIF(TRIM(CAST(c.cno AS VARCHAR)), '')"
	}
	return "1"
}

func ohCNODestResidencialCond(destExpr string) string {
	return destExpr + " IN ('casa popular', 'conjunto habitacional popular', 'residencial unifamiliar', 'residencial multifamiliar')"
}

func ohCNOWhereDominio(destExpr, dominio string) string {
	switch dominio {
	case "social":
		return destExpr + " IN ('casa popular', 'conjunto habitacional popular')"
	case "mercado":
		return destExpr + " IN ('residencial unifamiliar', 'residencial multifamiliar')"
	default:
		return ohCNODestResidencialCond(destExpr)
	}
}

// ohAnoExpr extrai ano (4 dígitos) de inteiros, datas ISO (YYYY-MM-DD), YYYYMM ou datas BR (DD/MM/YYYY).
func ohAnoExpr(table, alias string, candidatas ...string) string {
	col := ohDetectarColAno(table, candidatas...)
	if col == "" {
		return ""
	}
	if alias != "" {
		col = alias + "." + col
	}
	s := fmt.Sprintf("TRIM(CAST(%s AS VARCHAR))", col)
	return fmt.Sprintf(`CASE
		WHEN %s LIKE '__/__/____%%' THEN TRY_CAST(SUBSTR(%s, 7, 4) AS INTEGER)
		WHEN %s LIKE '__-__-____%%' THEN TRY_CAST(SUBSTR(%s, 7, 4) AS INTEGER)
		ELSE TRY_CAST(SUBSTR(%s, 1, 4) AS INTEGER)
	END`, s, s, s, s, s)
}

func ohFiltroAno(anoExpr, anoIni, anoFim string) ([]string, []interface{}) {
	where := []string{}
	args := []interface{}{}
	if anoExpr == "" {
		return where, args
	}
	if y, err := strconv.Atoi(strings.TrimSpace(anoIni)); err == nil && y > 1900 {
		where = append(where, anoExpr+" >= ?")
		args = append(args, y)
	}
	if y, err := strconv.Atoi(strings.TrimSpace(anoFim)); err == nil && y > 1900 {
		where = append(where, anoExpr+" <= ?")
		args = append(args, y)
	}
	return where, args
}

func ohSafeFloat(v sql.NullFloat64) float64 {
	if !v.Valid || math.IsNaN(v.Float64) || math.IsInf(v.Float64, 0) {
		return 0
	}
	return v.Float64
}

func ohSafeInt(v sql.NullInt64) int64 {
	if !v.Valid {
		return 0
	}
	return v.Int64
}

func ohQueryMaps(query string, args ...interface{}) ([]map[string]interface{}, error) {
	rows, err := DuckDB.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	cols, err := rows.Columns()
	if err != nil {
		return nil, err
	}
	out := make([]map[string]interface{}, 0)
	vals := make([]interface{}, len(cols))
	ptrs := make([]interface{}, len(cols))
	for i := range cols {
		ptrs[i] = &vals[i]
	}
	for rows.Next() {
		if err := rows.Scan(ptrs...); err != nil {
			return out, err
		}
		m := make(map[string]interface{}, len(cols))
		for i, c := range cols {
			switch v := vals[i].(type) {
			case nil:
				m[c] = nil
			case []byte:
				m[c] = string(v)
			case float64:
				if math.IsNaN(v) || math.IsInf(v, 0) {
					m[c] = nil
				} else {
					m[c] = v
				}
			default:
				m[c] = v
			}
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func ohDisponibilidadeMap() map[string]bool {
	obrasHabMu.RLock()
	defer obrasHabMu.RUnlock()
	res := make(map[string]bool, len(obrasHabDisponivel))
	for k, v := range obrasHabDisponivel {
		res[k] = v
	}
	return res
}

func ohNotasObrigatorias() gin.H {
	return gin.H{
		"nao_somar_fontes":  "Fontes sobrepostas (CNO captura ~79–89% de MCMV/SEHAB/CEHAB). Valores exibidos por fonte ou por quantidade de fontes ativas.",
		"valores_monetarios": "Todos os valores monetários estão em R$ nominais.",
		"perpart_completude": "Regularização fundiária (PERPART/REURB) possui baixa completude espacial: 267/2.952 registros com município identificado e 48 sub-municipais.",
		"obrasgov_recife":   "Em mapas de pontos brutos, o empilhamento genérico de 1.698 linhas no centro de Recife foi filtrado.",
		"cno_area":          "Área do CNO utiliza métrica winsorizada (limite de 100.000 m²/obra).",
	}
}

// GetObrasHabResumo retorna agregados por município (185 mun.) e totais por fonte (sem soma cruzada).
// Usado por Mapas (zoom < 10) e Programas (Habitação e Obras).
func GetObrasHabResumo(c *gin.Context) {
	if DuckDB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Base analítica indisponível."})
		return
	}
	dominio := strings.ToLower(strings.TrimSpace(c.DefaultQuery("dominio", "social")))
	modalidade := strings.TrimSpace(c.Query("modalidade"))
	agente := strings.TrimSpace(c.Query("agente"))
	anoIni := strings.TrimSpace(c.Query("ano_ini"))
	anoFim := strings.TrimSpace(c.Query("ano_fim"))

	cacheKey := strings.Join([]string{dominio, modalidade, agente, anoIni, anoFim}, "|")
	obrasHabMu.RLock()
	if cached, ok := obrasHabResumoCache[cacheKey]; ok {
		obrasHabMu.RUnlock()
		c.Data(http.StatusOK, "application/json; charset=utf-8", cached)
		return
	}
	obrasHabMu.RUnlock()

	type munAgg struct {
		IBGE6              string  `json:"ibge6"`
		Municipio          string  `json:"municipio"`
		RD                 string  `json:"rd"`
		MCMVN              int64   `json:"mcmv_n"`
		MCMVUHContr        float64 `json:"mcmv_uh_contratadas"`
		MCMVUHEntreg       float64 `json:"mcmv_uh_entregues"`
		MCMVUHPend         float64 `json:"mcmv_uh_pendentes"`
		MCMVUHCanc         float64 `json:"mcmv_uh_canceladas"`
		MCMVValor          float64 `json:"mcmv_valor_contratado"`
		MCMVDesemb         float64 `json:"mcmv_valor_desembolsado"`
		MCMVFinUH          float64 `json:"mcmv_fin_unidades"`
		MCMVFinValor       float64 `json:"mcmv_fin_valor"`
		MCMVFinSubsidio    float64 `json:"mcmv_fin_subsidio"`
		SEHABN             int64   `json:"sehab_n"`
		SEHABUH            float64 `json:"sehab_uh"`
		CEHABHab           int64   `json:"cehab_hab"`
		CEHABNaoHab        int64   `json:"cehab_nao_hab"`
		CNOPopular         int64   `json:"cno_popular"`
		CNOUnifam          int64   `json:"cno_unifam"`
		CNOMultifam        int64   `json:"cno_multifam"`
		CNOCasaPop         int64   `json:"cno_casa_popular"`
		CNOConjPop         int64   `json:"cno_conj_hab_popular"`
		CNOUrbanizacao     int64   `json:"cno_urbanizacao"`
		ObrasGovHab        int64   `json:"obrasgov_hab"`
		ObrasGovN          int64   `json:"obrasgov_n"`
		ObrasGovEmExec     int64   `json:"obrasgov_em_exec"`
		ObrasGovConcl      int64   `json:"obrasgov_concluidas"`
		ObrasGovParal      int64   `json:"obrasgov_paralisadas"`
		ObrasGovValor      float64 `json:"obrasgov_valor_previsto"`
		PERPARTN           int64   `json:"perpart_n"`
		PERPARTTitulos     float64 `json:"perpart_titulos"`
		PopTotal           float64 `json:"pop_total"`
		PctPopFCU          float64 `json:"pct_pop_fcu"`
		PctPopRural        float64 `json:"pct_pop_rural"`
		NHexDescompassoRD  int64   `json:"n_hex_descompasso_rd"`
		NFontesAtivas      int     `json:"n_fontes_obras_ativas"`
	}

	muns := make(map[string]*munAgg, 190)
	if rows, err := DuckDB.Query(`SELECT ibge6_clean, municipio, COALESCE(regiao_de_desenvolvimento, '') FROM v_demografia ORDER BY municipio`); err == nil {
		for rows.Next() {
			var i6, nm, rd string
			if rows.Scan(&i6, &nm, &rd) == nil && len(i6) == 6 {
				muns[i6] = &munAgg{IBGE6: i6, Municipio: nm, RD: rd}
			}
		}
		rows.Close()
	} else {
		log.Printf("⚠️ [Obras & Hab.] Erro ao consultar v_demografia: %v", err)
	}

	ensure := func(i6 string) *munAgg {
		if len(i6) != 6 {
			return nil
		}
		if m, ok := muns[i6]; ok {
			return m
		}
		return nil
	}

	// 1. MCMV Projetos (deduplicado) + quebras por modalidade e agente financeiro
	modalidadesMCMV := make([]string, 0)
	mcmvPorModalidade := make([]map[string]interface{}, 0)
	mcmvPorAgente := make([]map[string]interface{}, 0)
	if ohTemTabela("v_mcmv_projects") {
		tbl := "v_mcmv_projects"
		if _, err := DuckDB.Exec("SELECT 1 FROM v_mcmv_projects_dedup LIMIT 1"); err == nil {
			tbl = "v_mcmv_projects_dedup"
		}
		modCol := ohPrimeiraCol("v_mcmv_projects", "modality", "modalidade")
		uhContrCol := ohPrimeiraCol("v_mcmv_projects", "units_contracted")
		uhEntregCol := ohPrimeiraCol("v_mcmv_projects", "units_delivered")
		uhPendCol := ohPrimeiraCol("v_mcmv_projects", "units_outstanding")
		uhCancCol := ohPrimeiraCol("v_mcmv_projects", "units_cancelled")
		valCol := ohPrimeiraCol("v_mcmv_projects", "amount_contracted")
		desembCol := ohPrimeiraCol("v_mcmv_projects", "amount_disbursed")
		agenteExpr := ohMCMVNomalizarAgenteExpr("")

		if modCol != "" {
			if rows, err := DuckDB.Query(fmt.Sprintf(`SELECT DISTINCT TRIM(CAST(%s AS VARCHAR)) AS m FROM %s WHERE %s IS NOT NULL AND TRIM(CAST(%s AS VARCHAR)) <> '' ORDER BY m`, modCol, tbl, modCol, modCol)); err == nil {
				for rows.Next() {
					var s string
					if rows.Scan(&s) == nil && s != "" {
						modalidadesMCMV = append(modalidadesMCMV, s)
					}
				}
				rows.Close()
			}
		}

		whereBase := []string{"1=1"}
		argsBase := []interface{}{}
		anoExprMCMV := ohAnoExpr("v_mcmv_projects", "", ohColAnoMCMV())
		if wAno, aAno := ohFiltroAno(anoExprMCMV, anoIni, anoFim); len(wAno) > 0 {
			whereBase = append(whereBase, wAno...)
			argsBase = append(argsBase, aAno...)
		}

		where := append([]string{}, whereBase...)
		args := append([]interface{}{}, argsBase...)
		if modalidade != "" && modCol != "" {
			where = append(where, fmt.Sprintf("LOWER(TRIM(CAST(%s AS VARCHAR))) = LOWER(?)", modCol))
			args = append(args, modalidade)
		}
		if agente != "" && ohPrimeiraCol("v_mcmv_projects", "financial_agent", "agente_financeiro") != "" {
			where = append(where, fmt.Sprintf("LOWER(%s) = LOWER(?)", agenteExpr))
			args = append(args, agente)
		}

		sumExpr := func(col string) string {
			if col == "" {
				return "0"
			}
			return fmt.Sprintf("COALESCE(SUM(TRY_CAST(%s AS DOUBLE)), 0)", col)
		}
		sumContr := sumExpr(uhContrCol)
		sumEntreg := sumExpr(uhEntregCol)
		sumPend := sumExpr(uhPendCol)
		sumCanc := sumExpr(uhCancCol)
		sumVal := sumExpr(valCol)
		sumDesemb := sumExpr(desembCol)

		q := fmt.Sprintf(`
			SELECT %s AS ibge6, COUNT(*) AS n, %s AS uh_c, %s AS uh_e, %s AS uh_p, %s AS uh_x, %s AS val, %s AS desemb
			FROM %s
			WHERE %s
			GROUP BY 1
		`, ohExprIBGE6("v_mcmv_projects"), sumContr, sumEntreg, sumPend, sumCanc, sumVal, sumDesemb, tbl, strings.Join(where, " AND "))
		if rows, err := DuckDB.Query(q, args...); err == nil {
			for rows.Next() {
				var i6 string
				var n int64
				var uhC, uhE, uhP, uhX, val, desemb sql.NullFloat64
				if rows.Scan(&i6, &n, &uhC, &uhE, &uhP, &uhX, &val, &desemb) == nil {
					if m := ensure(i6); m != nil {
						m.MCMVN = n
						m.MCMVUHContr = ohSafeFloat(uhC)
						m.MCMVUHEntreg = ohSafeFloat(uhE)
						m.MCMVUHPend = ohSafeFloat(uhP)
						m.MCMVUHCanc = ohSafeFloat(uhX)
						m.MCMVValor = ohSafeFloat(val)
						m.MCMVDesemb = ohSafeFloat(desemb)
					}
				}
			}
			rows.Close()
		} else {
			log.Printf("⚠️ [Obras & Hab.] Erro MCMV resumo: %v", err)
		}

		// Quebra por modalidade (respeita período e agente)
		if modCol != "" {
			wMod := append([]string{}, where...)
			aMod := append([]interface{}{}, args...)
			if rowsMod, err := ohQueryMaps(fmt.Sprintf(`
				SELECT COALESCE(NULLIF(TRIM(CAST(%s AS VARCHAR)), ''), 'Não informada') AS modalidade,
					COUNT(*) AS projetos,
					%s AS uh_contratadas,
					%s AS uh_entregues,
					%s AS uh_pendentes,
					%s AS uh_canceladas,
					%s AS valor_contratado
				FROM %s WHERE %s
				GROUP BY 1 ORDER BY 3 DESC
			`, modCol, sumContr, sumEntreg, sumPend, sumCanc, sumVal, tbl, strings.Join(wMod, " AND ")), aMod...); err == nil {
				mcmvPorModalidade = rowsMod
			} else {
				log.Printf("⚠️ [Obras & Hab.] Erro MCMV modalidades: %v", err)
			}
		}

		// Quebra por agente financeiro (CAIXA / CEHAB/PE / Outros)
		if ohPrimeiraCol("v_mcmv_projects", "financial_agent", "agente_financeiro") != "" {
			if rowsAg, err := ohQueryMaps(fmt.Sprintf(`
				SELECT %s AS agente,
					COUNT(*) AS projetos,
					%s AS uh_contratadas,
					%s AS uh_entregues,
					%s AS uh_pendentes,
					%s AS uh_canceladas,
					%s AS valor_contratado
				FROM %s WHERE %s
				GROUP BY 1 ORDER BY 3 DESC
			`, agenteExpr, sumContr, sumEntreg, sumPend, sumCanc, sumVal, tbl, strings.Join(where, " AND ")), args...); err == nil {
				mcmvPorAgente = rowsAg
			} else {
				log.Printf("⚠️ [Obras & Hab.] Erro MCMV agentes: %v", err)
			}
		}
	}

	// 2. MCMV Financiamento agregado (summary)
	if ohTemTabela("v_mcmv_fin_summary") {
		where := []string{"1=1"}
		args := []interface{}{}
		if anoExprFin := ohAnoExpr("v_mcmv_fin_summary", "", "ano", "year", "ano_mes", "year_month", "competencia"); anoExprFin != "" {
			if wA, aA := ohFiltroAno(anoExprFin, anoIni, anoFim); len(wA) > 0 {
				where = append(where, wA...)
				args = append(args, aA...)
			}
		} else {
			log.Printf("ℹ️ [Obras & Hab.] Coluna de ano não detectada em v_mcmv_fin_summary")
		}
		uCol := ohPrimeiraCol("v_mcmv_fin_summary", "units_financed")
		vCol := ohPrimeiraCol("v_mcmv_fin_summary", "amount_financed")
		sCol := ohPrimeiraCol("v_mcmv_fin_summary", "subsidy_total")
		if uCol != "" {
			sumV := "0"
			if vCol != "" {
				sumV = fmt.Sprintf("COALESCE(SUM(TRY_CAST(%s AS DOUBLE)), 0)", vCol)
			}
			sumS := "0"
			if sCol != "" {
				sumS = fmt.Sprintf("COALESCE(SUM(TRY_CAST(%s AS DOUBLE)), 0)", sCol)
			}
			q := fmt.Sprintf(`SELECT %s, COALESCE(SUM(TRY_CAST(%s AS DOUBLE)), 0), %s, %s FROM v_mcmv_fin_summary WHERE %s GROUP BY 1`,
				ohExprIBGE6("v_mcmv_fin_summary"), uCol, sumV, sumS, strings.Join(where, " AND "))
			if rows, err := DuckDB.Query(q, args...); err == nil {
				for rows.Next() {
					var i6 string
					var u, v, s sql.NullFloat64
					if rows.Scan(&i6, &u, &v, &s) == nil {
						if m := ensure(i6); m != nil {
							m.MCMVFinUH = ohSafeFloat(u)
							m.MCMVFinValor = ohSafeFloat(v)
							m.MCMVFinSubsidio = ohSafeFloat(s)
						}
					}
				}
				rows.Close()
			} else {
				log.Printf("⚠️ [Obras & Hab.] Erro MCMV Fin resumo: %v", err)
			}
		}
	}

	// 3. SEHAB (df_habitacao)
	if ohTemTabela("v_sehab_hab") {
		uhExpr := "0"
		if c := ohPrimeiraCol("v_sehab_hab", "uh"); c != "" {
			uhExpr = fmt.Sprintf("COALESCE(SUM(TRY_CAST(%s AS DOUBLE)), 0)", c)
		}
		q := fmt.Sprintf(`SELECT %s, COUNT(*), %s FROM v_sehab_hab GROUP BY 1`, ohExprIBGE6("v_sehab_hab"), uhExpr)
		if rows, err := DuckDB.Query(q); err == nil {
			for rows.Next() {
				var i6 string
				var n int64
				var uh sql.NullFloat64
				if rows.Scan(&i6, &n, &uh) == nil {
					if m := ensure(i6); m != nil {
						m.SEHABN = n
						m.SEHABUH = ohSafeFloat(uh)
					}
				}
			}
			rows.Close()
		} else {
			log.Printf("⚠️ [Obras & Hab.] Erro SEHAB resumo: %v", err)
		}
	}

	// 4. CEHAB (df_obras)
	if ohTemTabela("v_cehab_obras") {
		rx := ohRegexCehabHab("v_cehab_obras")
		q := fmt.Sprintf(`SELECT %s, SUM(CASE WHEN %s THEN 1 ELSE 0 END), SUM(CASE WHEN NOT (%s) THEN 1 ELSE 0 END) FROM v_cehab_obras GROUP BY 1`,
			ohExprIBGE6("v_cehab_obras"), rx, rx)
		if rows, err := DuckDB.Query(q); err == nil {
			for rows.Next() {
				var i6 string
				var hab, nhab sql.NullInt64
				if rows.Scan(&i6, &hab, &nhab) == nil {
					if m := ensure(i6); m != nil {
						m.CEHABHab = ohSafeInt(hab)
						m.CEHABNaoHab = ohSafeInt(nhab)
					}
				}
			}
			rows.Close()
		} else {
			log.Printf("⚠️ [Obras & Hab.] Erro CEHAB resumo: %v", err)
		}
	}

	// 5. CNO — SOMENTE 4 destinações residenciais × (Obra Nova, Existente, Reforma) + Urbanização (CNAE 4213-8/00)
	cnoCfg := ohResolverFonteCNO()
	cnoColAno := ohColAnoCNO()
	cnoColCNAE := ohColCNAE()
	cnoFiltroAnoAtivo := false
	var cnoPopNova, cnoPopExist, cnoPopRef, cnoMercNova, cnoMercExist, cnoMercRef int64
	var cnoUrbNova, cnoUrbExist, cnoUrbRef int64
	if cnoCfg.fonte == "v_cno_pe" || cnoCfg.fonte == "v_cno_pe+v_cno_areas_pe" {
		where := []string{ohCNOCatCondPermitidas(cnoCfg)}
		args := []interface{}{}
		if cnoColAno != "" {
			dtExpr := ohAnoExpr("v_cno_pe", "c", cnoColAno)
			cnoFiltroAnoAtivo = dtExpr != ""
			if wAno, aAno := ohFiltroAno(dtExpr, anoIni, anoFim); len(wAno) > 0 {
				where = append(where, wAno...)
				args = append(args, aAno...)
			}
		} else {
			log.Printf("ℹ️ [Obras & Hab.] Coluna de ano/data não detectada em v_cno_pe")
		}
		destExpr := ohCNODestExpr(cnoCfg)
		catExpr := ohCNOCatExpr(cnoCfg)
		fromSQL := "v_cno_pe c"
		if cnoCfg.usaJoin {
			fromSQL = "v_cno_pe c INNER JOIN v_cno_areas_pe a ON TRIM(CAST(c.cno AS VARCHAR)) = TRIM(CAST(a.cno AS VARCHAR))"
		}
		keyExpr := ohCNOKeyExpr(cnoCfg)
		cntExpr := func(cond string) string {
			if cnoCfg.usaJoin && keyExpr != "1" {
				return fmt.Sprintf("COUNT(DISTINCT CASE WHEN %s THEN %s END)", cond, keyExpr)
			}
			return fmt.Sprintf("SUM(CASE WHEN %s THEN 1 ELSE 0 END)", cond)
		}
		condPop := destExpr + " IN ('casa popular', 'conjunto habitacional popular')"
		condCasaPop := destExpr + " = 'casa popular'"
		condConjPop := destExpr + " = 'conjunto habitacional popular'"
		condUni := destExpr + " = 'residencial unifamiliar'"
		condMulti := destExpr + " = 'residencial multifamiliar'"
		condMerc := destExpr + " IN ('residencial unifamiliar', 'residencial multifamiliar')"

		q := fmt.Sprintf(`
			SELECT %s AS ibge6,
				%s AS pop,
				%s AS casa_pop,
				%s AS conj_pop,
				%s AS uni,
				%s AS multi
			FROM %s
			WHERE %s AND %s
			GROUP BY 1
		`, ohExprIBGE6Alias("v_cno_pe", "c"),
			cntExpr(condPop),
			cntExpr(condCasaPop),
			cntExpr(condConjPop),
			cntExpr(condUni),
			cntExpr(condMulti),
			fromSQL, strings.Join(where, " AND "), ohCNODestResidencialCond(destExpr))
		if rows, err := DuckDB.Query(q, args...); err == nil {
			for rows.Next() {
				var i6 string
				var pop, casaP, conjP, uni, multi sql.NullInt64
				if rows.Scan(&i6, &pop, &casaP, &conjP, &uni, &multi) == nil {
					if m := ensure(i6); m != nil {
						m.CNOPopular = ohSafeInt(pop)
						m.CNOCasaPop = ohSafeInt(casaP)
						m.CNOConjPop = ohSafeInt(conjP)
						m.CNOUnifam = ohSafeInt(uni)
						m.CNOMultifam = ohSafeInt(multi)
					}
				}
			}
			rows.Close()
		} else {
			log.Printf("⚠️ [Obras & Hab.] Erro CNO residencial resumo (%s): %v", cnoCfg.fonte, err)
		}

		// Breakdown por tipo de intervenção (Obra Nova / Existente / Reforma) — sem Acréscimo e sem Demolição
		if catExpr != "" {
			var pN, pE, pR, mN, mE, mR sql.NullInt64
			qCat := fmt.Sprintf(`
				SELECT %s, %s, %s, %s, %s, %s
				FROM %s
				WHERE %s AND %s
			`,
				cntExpr(condPop+" AND "+catExpr+" = 'obra nova'"),
				cntExpr(condPop+" AND "+catExpr+" = 'existente'"),
				cntExpr(condPop+" AND "+catExpr+" = 'reforma'"),
				cntExpr(condMerc+" AND "+catExpr+" = 'obra nova'"),
				cntExpr(condMerc+" AND "+catExpr+" = 'existente'"),
				cntExpr(condMerc+" AND "+catExpr+" = 'reforma'"),
				fromSQL, strings.Join(where, " AND "), ohCNODestResidencialCond(destExpr))
			if err := DuckDB.QueryRow(qCat, args...).Scan(&pN, &pE, &pR, &mN, &mE, &mR); err == nil {
				cnoPopNova, cnoPopExist, cnoPopRef = ohSafeInt(pN), ohSafeInt(pE), ohSafeInt(pR)
				cnoMercNova, cnoMercExist, cnoMercRef = ohSafeInt(mN), ohSafeInt(mE), ohSafeInt(mR)
			} else {
				log.Printf("⚠️ [Obras & Hab.] Erro CNO categorias resumo: %v", err)
			}
		}

		// CNO Obras de Urbanização (apenas CNAE 4213-8/00 + Obra Nova / Existente / Reforma)
		if cnoColCNAE != "" {
			wUrb := []string{"1=1"}
			aUrb := []interface{}{}
			if cnoColAno != "" {
				dtExpr := ohAnoExpr("v_cno_pe", "c", cnoColAno)
				if wAno, aAno := ohFiltroAno(dtExpr, anoIni, anoFim); len(wAno) > 0 {
					wUrb = append(wUrb, wAno...)
					aUrb = append(aUrb, aAno...)
				}
			}
			cnaeNorm := fmt.Sprintf("REPLACE(REPLACE(REPLACE(TRIM(CAST(%s AS VARCHAR)), '-', ''), '/', ''), '.', '')", cnoColCNAE)
			areaJoinUrb := ""
			catExprUrb := "''"
			if cnoCfg.joinAreas || (ohTemTabela("v_cno_areas_pe") && ohTemCol("v_cno_areas_pe", "cno")) {
				if cnoCfg.catCol != "" {
					areaJoinUrb = "INNER JOIN (SELECT DISTINCT TRIM(CAST(cno AS VARCHAR)) AS cno_k, LOWER(TRIM(CAST(" + cnoCfg.catCol + " AS VARCHAR))) AS cat_k FROM v_cno_areas_pe WHERE LOWER(TRIM(CAST(" + cnoCfg.catCol + " AS VARCHAR))) IN ('obra nova', 'existente', 'reforma')) ar ON TRIM(CAST(c.cno AS VARCHAR)) = ar.cno_k"
					catExprUrb = "ar.cat_k"
				}
			}
			qUrb := fmt.Sprintf(`
				SELECT %s AS ibge6,
					COUNT(DISTINCT TRIM(CAST(c.cno AS VARCHAR))) AS tot,
					COUNT(DISTINCT CASE WHEN %s = 'obra nova' THEN TRIM(CAST(c.cno AS VARCHAR)) END) AS nova,
					COUNT(DISTINCT CASE WHEN %s = 'existente' THEN TRIM(CAST(c.cno AS VARCHAR)) END) AS exist,
					COUNT(DISTINCT CASE WHEN %s = 'reforma' THEN TRIM(CAST(c.cno AS VARCHAR)) END) AS ref
				FROM v_cno_pe c
				INNER JOIN (
					SELECT DISTINCT TRIM(CAST(cno AS VARCHAR)) AS cno_k
					FROM v_cno_cnaes_pe
					WHERE %s LIKE '4213800%%'
				) cn ON TRIM(CAST(c.cno AS VARCHAR)) = cn.cno_k
				%s
				WHERE %s
				GROUP BY 1
			`, ohExprIBGE6Alias("v_cno_pe", "c"), catExprUrb, catExprUrb, catExprUrb, cnaeNorm, areaJoinUrb, strings.Join(wUrb, " AND "))
			if rows, err := DuckDB.Query(qUrb, aUrb...); err == nil {
				for rows.Next() {
					var i6 string
					var tot, nova, ex, ref sql.NullInt64
					if rows.Scan(&i6, &tot, &nova, &ex, &ref) == nil {
						if m := ensure(i6); m != nil {
							m.CNOUrbanizacao = ohSafeInt(tot)
						}
						cnoUrbNova += ohSafeInt(nova)
						cnoUrbExist += ohSafeInt(ex)
						cnoUrbRef += ohSafeInt(ref)
					}
				}
				rows.Close()
			} else {
				log.Printf("⚠️ [Obras & Hab.] Erro CNO urbanização (4213800): %v", err)
			}
		}
	} else if cnoCfg.fonte == "v_painel_obras_h3" {
		// Fallback leve via painel H3 se destination não foi localizada em v_cno_pe/v_cno_areas_pe
		log.Printf("ℹ️ [Obras & Hab.] CNO resumo usando fallback v_painel_obras_h3 (sem filtro anual / sem categorias).")
		q := fmt.Sprintf(`
			SELECT %s AS ibge6,
				COALESCE(SUM(TRY_CAST(cno_resid_pop AS BIGINT)), 0),
				COALESCE(SUM(TRY_CAST(cno_resid_unifam AS BIGINT)), 0),
				COALESCE(SUM(TRY_CAST(cno_resid_multifam AS BIGINT)), 0)
			FROM v_painel_obras_h3 GROUP BY 1
		`, ohExprIBGE6("v_painel_obras_h3"))
		if rows, err := DuckDB.Query(q); err == nil {
			for rows.Next() {
				var i6 string
				var pop, uni, multi sql.NullInt64
				if rows.Scan(&i6, &pop, &uni, &multi) == nil {
					if m := ensure(i6); m != nil {
						m.CNOPopular = ohSafeInt(pop)
						m.CNOUnifam = ohSafeInt(uni)
						m.CNOMultifam = ohSafeInt(multi)
					}
				}
			}
			rows.Close()
		} else {
			log.Printf("⚠️ [Obras & Hab.] Erro CNO fallback H3 resumo: %v", err)
		}
	}

	// 6. ObrasGov (excluindo as 200 de habitação para o bloco de Infraestrutura)
	ogColValor := ohColValorObrasGov()
	ogColAno := ohColAnoObrasGov()
	if ohTemTabela("v_obrasgov_pe") {
		rx := ohRegexObrasGovHab("v_obrasgov_pe")
		sitCol := ohPrimeiraCol("v_obrasgov_pe", "situacao", "status")
		emExecExpr := "0"
		conclExpr := "0"
		paralExpr := "0"
		if sitCol != "" {
			sitExpr := fmt.Sprintf("LOWER(COALESCE(CAST(%s AS VARCHAR), ''))", sitCol)
			emExecExpr = fmt.Sprintf("SUM(CASE WHEN NOT (%s) AND %s THEN 1 ELSE 0 END)", rx, ohLikeAny(sitExpr, "execu", "andamento"))
			conclExpr = fmt.Sprintf("SUM(CASE WHEN NOT (%s) AND %s THEN 1 ELSE 0 END)", rx, ohLikeAny(sitExpr, "conclu", "entreg", "finaliz"))
			paralExpr = fmt.Sprintf("SUM(CASE WHEN NOT (%s) AND %s THEN 1 ELSE 0 END)", rx, ohLikeAny(sitExpr, "paralis", "suspens", "cancel"))
		}
		valExpr := "0"
		if ogColValor != "" {
			valExpr = fmt.Sprintf("COALESCE(SUM(CASE WHEN NOT (%s) THEN %s ELSE 0 END), 0)", rx, ohNumBR(ogColValor))
		}
		whereOG := []string{"1=1"}
		argsOG := []interface{}{}
		if ogColAno != "" {
			if anoOG := ohAnoExpr("v_obrasgov_pe", "", ogColAno); anoOG != "" {
				if wAno, aAno := ohFiltroAno(anoOG, anoIni, anoFim); len(wAno) > 0 {
					whereOG = append(whereOG, wAno...)
					argsOG = append(argsOG, aAno...)
				}
			}
		}
		q := fmt.Sprintf(`
			SELECT %s AS ibge6,
				SUM(CASE WHEN %s THEN 1 ELSE 0 END) AS hab,
				SUM(CASE WHEN NOT (%s) THEN 1 ELSE 0 END) AS infra,
				%s, %s, %s, %s
			FROM v_obrasgov_pe
			WHERE %s
			GROUP BY 1
		`, ohExprIBGE6("v_obrasgov_pe"), rx, rx, emExecExpr, conclExpr, paralExpr, valExpr, strings.Join(whereOG, " AND "))
		if rows, err := DuckDB.Query(q, argsOG...); err == nil {
			for rows.Next() {
				var i6 string
				var hab, infra, ex, cc, pr sql.NullInt64
				var val sql.NullFloat64
				if rows.Scan(&i6, &hab, &infra, &ex, &cc, &pr, &val) == nil {
					if m := ensure(i6); m != nil {
						m.ObrasGovHab = ohSafeInt(hab)
						m.ObrasGovN = ohSafeInt(infra)
						m.ObrasGovEmExec = ohSafeInt(ex)
						m.ObrasGovConcl = ohSafeInt(cc)
						m.ObrasGovParal = ohSafeInt(pr)
						m.ObrasGovValor = ohSafeFloat(val)
					}
				}
			}
			rows.Close()
		} else {
			log.Printf("⚠️ [Obras & Hab.] Erro ObrasGov resumo: %v", err)
		}
	}

	// 7. PERPART / REURB (apenas registros com município preenchido; baixa completude espacial)
	var perpartTotalRows, perpartComMun int64
	if ohTemTabela("v_perpart_pe") {
		_ = DuckDB.QueryRow(`SELECT COUNT(*) FROM v_perpart_pe`).Scan(&perpartTotalRows)
		titExpr := "0"
		if c := ohPrimeiraCol("v_perpart_pe", "titulos", "regularizacoes"); c != "" {
			titExpr = fmt.Sprintf("COALESCE(SUM(TRY_CAST(%s AS DOUBLE)), 0)", c)
		}
		q := fmt.Sprintf(`SELECT %s AS ibge6, COUNT(*) AS n, %s FROM v_perpart_pe WHERE LENGTH(%s) = 6 GROUP BY 1`,
			ohExprIBGE6("v_perpart_pe"), titExpr, ohExprIBGE6("v_perpart_pe"))
		if rows, err := DuckDB.Query(q); err == nil {
			for rows.Next() {
				var i6 string
				var n int64
				var tit sql.NullFloat64
				if rows.Scan(&i6, &n, &tit) == nil {
					perpartComMun += n
					if m := ensure(i6); m != nil {
						m.PERPARTN = n
						m.PERPARTTitulos = ohSafeFloat(tit)
					}
				}
			}
			rows.Close()
		} else {
			log.Printf("⚠️ [Obras & Hab.] Erro PERPART resumo: %v", err)
		}
	}

	// 8. Contexto territorial agregado a partir do painel H3 res 8
	if ohTemTabela("v_painel_obras_h3") {
		fcuExpr := "0"
		if ohTemCol("v_painel_obras_h3", "flag_fcu") {
			fcuExpr = "COALESCE(SUM(CASE WHEN " + ohBoolExpr("flag_fcu") + " THEN COALESCE(TRY_CAST(pop_ph AS DOUBLE), 0) ELSE 0 END), 0)"
		}
		rurExpr := "0"
		if ohTemCol("v_painel_obras_h3", "flag_rural") {
			rurExpr = "COALESCE(SUM(CASE WHEN " + ohBoolExpr("flag_rural") + " THEN COALESCE(TRY_CAST(pop_ph AS DOUBLE), 0) ELSE 0 END), 0)"
		}
		descExpr := "0"
		if ohTemCol("v_painel_obras_h3", "flag_descompasso_rd_q12") {
			descExpr = "COALESCE(SUM(CASE WHEN " + ohBoolExpr("flag_descompasso_rd_q12") + " THEN 1 ELSE 0 END), 0)"
		}
		q := fmt.Sprintf(`
			SELECT %s AS ibge6,
				COALESCE(SUM(TRY_CAST(pop_ph AS DOUBLE)), 0) AS pop_tot,
				%s AS pop_fcu,
				%s AS pop_rur,
				%s AS n_desc
			FROM v_painel_obras_h3
			GROUP BY 1
		`, ohExprIBGE6("v_painel_obras_h3"), fcuExpr, rurExpr, descExpr)
		if rows, err := DuckDB.Query(q); err == nil {
			for rows.Next() {
				var i6 string
				var popTot, popFCU, popRur sql.NullFloat64
				var nDesc sql.NullInt64
				if rows.Scan(&i6, &popTot, &popFCU, &popRur, &nDesc) == nil {
					if m := ensure(i6); m != nil {
						pt := ohSafeFloat(popTot)
						m.PopTotal = pt
						if pt > 0 {
							m.PctPopFCU = math.Round((ohSafeFloat(popFCU)/pt)*1000) / 10
							m.PctPopRural = math.Round((ohSafeFloat(popRur)/pt)*1000) / 10
						}
						m.NHexDescompassoRD = ohSafeInt(nDesc)
					}
				}
			}
			rows.Close()
		}
	}

	// Calcula n_fontes_obras_ativas por município (sem somar volumes sobrepostos) e totais por fonte
	lista := make([]*munAgg, 0, len(muns))
	totais := gin.H{}
	var totMCMVN, totSEHABN, totCEHABHab, totCEHABNaoHab, totCNOPop, totCNOCasaPop, totCNOConjPop, totCNOUni, totCNOMulti, totCNOUrb int64
	var totOGHab, totOGN, totOGExec, totOGConcl, totOGParal, totPERPARTN int64
	var totMCMVUHC, totMCMVUHE, totMCMVUHP, totMCMVUHCanc, totMCMVVal, totMCMVDesemb, totMCMVFinU, totMCMVFinV, totMCMVFinS, totSEHABUH, totOGVal, totPERPARTTit float64
	var munMCMV, munSEHAB, munCEHABHab, munOG, munCNOPop, munCNOMercado, munCNOUrb int

	for _, m := range muns {
		nf := 0
		if m.MCMVN > 0 {
			nf++
			munMCMV++
		}
		if m.SEHABN > 0 {
			nf++
			munSEHAB++
		}
		if m.CEHABHab > 0 {
			nf++
			munCEHABHab++
		}
		if m.CEHABNaoHab > 0 {
			nf++
		}
		if m.ObrasGovN > 0 || m.ObrasGovHab > 0 {
			nf++
			munOG++
		}
		if m.CNOPopular > 0 {
			munCNOPop++
		}
		if m.CNOUnifam > 0 || m.CNOMultifam > 0 {
			munCNOMercado++
		}
		if m.CNOUrbanizacao > 0 {
			munCNOUrb++
		}
		if m.CNOPopular > 0 || m.CNOUnifam > 0 || m.CNOMultifam > 0 || m.CNOUrbanizacao > 0 {
			nf++
		}
		m.NFontesAtivas = nf
		lista = append(lista, m)

		totMCMVN += m.MCMVN
		totMCMVUHC += m.MCMVUHContr
		totMCMVUHE += m.MCMVUHEntreg
		totMCMVUHP += m.MCMVUHPend
		totMCMVUHCanc += m.MCMVUHCanc
		totMCMVVal += m.MCMVValor
		totMCMVDesemb += m.MCMVDesemb
		totMCMVFinU += m.MCMVFinUH
		totMCMVFinV += m.MCMVFinValor
		totMCMVFinS += m.MCMVFinSubsidio
		totSEHABN += m.SEHABN
		totSEHABUH += m.SEHABUH
		totCEHABHab += m.CEHABHab
		totCEHABNaoHab += m.CEHABNaoHab
		totCNOPop += m.CNOPopular
		totCNOCasaPop += m.CNOCasaPop
		totCNOConjPop += m.CNOConjPop
		totCNOUni += m.CNOUnifam
		totCNOMulti += m.CNOMultifam
		totCNOUrb += m.CNOUrbanizacao
		totOGHab += m.ObrasGovHab
		totOGN += m.ObrasGovN
		totOGExec += m.ObrasGovEmExec
		totOGConcl += m.ObrasGovConcl
		totOGParal += m.ObrasGovParal
		totOGVal += m.ObrasGovValor
		totPERPARTN += m.PERPARTN
		totPERPARTTit += m.PERPARTTitulos
	}

	totais["mcmv"] = gin.H{
		"projetos":           totMCMVN,
		"uh_contratadas":     totMCMVUHC,
		"uh_entregues":       totMCMVUHE,
		"uh_pendentes":       totMCMVUHP,
		"uh_canceladas":      totMCMVUHCanc,
		"valor_contratado":   totMCMVVal,
		"valor_desembolsado": totMCMVDesemb,
		"municipios":         munMCMV,
		"por_modalidade":     mcmvPorModalidade,
		"por_agente":         mcmvPorAgente,
	}
	totais["mcmv_financiamento"] = gin.H{"unidades": totMCMVFinU, "valor_financiado": totMCMVFinV, "subsidio_total": totMCMVFinS}
	totais["sehab"] = gin.H{"projetos": totSEHABN, "uh": totSEHABUH, "municipios": munSEHAB}
	totais["cehab"] = gin.H{"habitacao": totCEHABHab, "nao_habitacao": totCEHABNaoHab, "municipios_hab": munCEHABHab}
	totais["cno"] = gin.H{
		"popular":               totCNOPop,
		"casa_popular":          totCNOCasaPop,
		"conj_hab_popular":      totCNOConjPop,
		"unifamiliar":           totCNOUni,
		"multifamiliar":         totCNOMulti,
		"urbanizacao_4213800":   totCNOUrb,
		"municipios_popular":    munCNOPop,
		"municipios_mercado":    munCNOMercado,
		"municipios_urbaniz":    munCNOUrb,
		"pop_categorias":        gin.H{"obra_nova": cnoPopNova, "existente": cnoPopExist, "reforma": cnoPopRef},
		"mercado_categorias":    gin.H{"obra_nova": cnoMercNova, "existente": cnoMercExist, "reforma": cnoMercRef},
		"urbanizacao_categorias": gin.H{"obra_nova": cnoUrbNova, "existente": cnoUrbExist, "reforma": cnoUrbRef},
	}
	totais["obrasgov"] = gin.H{"habitacao": totOGHab, "infra_nao_hab": totOGN, "em_execucao": totOGExec, "concluidas": totOGConcl, "paralisadas": totOGParal, "valor_previsto": totOGVal, "municipios": munOG}
	totais["perpart"] = gin.H{"registros_com_municipio": totPERPARTN, "total_registros": perpartTotalRows, "sem_municipio": perpartTotalRows - perpartComMun, "titulos_com_municipio": totPERPARTTit, "baixa_completude_espacial": true}

	payload, err := json.Marshal(gin.H{
		"dominio":              dominio,
		"municipios":           lista,
		"totais_por_fonte":     totais,
		"modalidades_mcmv":     modalidadesMCMV,
		"disponibilidade":      ohDisponibilidadeMap(),
		"cno_fonte":            cnoCfg.fonte,
		"cno_filtro_ano_ativo": cnoFiltroAnoAtivo,
		"diagnostico": gin.H{
			"cno_fonte":          cnoCfg.fonte,
			"cno_col_dest":       cnoCfg.destCol,
			"cno_col_cat":        cnoCfg.catCol,
			"cno_col_area":       cnoCfg.areaCol,
			"cno_col_cnae":       cnoColCNAE,
			"cno_col_ano":        cnoColAno,
			"obrasgov_col_valor": ogColValor,
			"obrasgov_col_ano":   ogColAno,
			"mcmv_col_ano":       ohColAnoMCMV(),
			"mcmv_fin_col_ano":   ohColAnoMCMVFin(),
		},
		"notas": ohNotasObrigatorias(),
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Erro ao serializar resumo de Obras & Habitação."})
		return
	}

	obrasHabMu.Lock()
	obrasHabResumoCache[cacheKey] = payload
	obrasHabMu.Unlock()

	c.Data(http.StatusOK, "application/json; charset=utf-8", payload)
}

// GetObrasHabPontos retorna pontos estratégicos (MCMV, SEHAB, ObrasGov filtrado, PERPART) para clustering leve.
// CNO bruto (~47.500+ linhas) NÃO é retornado aqui — use /obras-habitacao/resumo ou /obras-habitacao/h3.
func GetObrasHabPontos(c *gin.Context) {
	if DuckDB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Base analítica indisponível."})
		return
	}
	dominio := strings.ToLower(strings.TrimSpace(c.DefaultQuery("dominio", "social")))
	fonte := strings.ToLower(strings.TrimSpace(c.DefaultQuery("fonte", "todas")))
	ibge6 := strings.TrimSpace(c.Query("ibge6"))
	modalidade := strings.TrimSpace(c.Query("modalidade"))
	limite := 3500
	if l, err := strconv.Atoi(c.Query("limite")); err == nil && l > 0 && l <= 6000 {
		limite = l
	}

	type pontoFeat struct {
		Type     string                 `json:"type"`
		Geometry map[string]interface{} `json:"geometry"`
		Props    map[string]interface{} `json:"properties"`
	}
	features := make([]pontoFeat, 0, 512)

	addFromQuery := func(q string, args ...interface{}) {
		if len(features) >= limite {
			return
		}
		rows, err := DuckDB.Query(q, args...)
		if err != nil {
			log.Printf("⚠️ [Obras & Hab.] Query de pontos falhou: %v", err)
			return
		}
		defer rows.Close()
		for rows.Next() && len(features) < limite {
			var src, nome, status, mod, gs string
			var lat, lng, val sql.NullFloat64
			if err := rows.Scan(&src, &nome, &status, &mod, &gs, &lat, &lng, &val); err != nil {
				continue
			}
			if !lat.Valid || !lng.Valid {
				continue
			}
			features = append(features, pontoFeat{
				Type: "Feature",
				Geometry: map[string]interface{}{
					"type":        "Point",
					"coordinates": []float64{lng.Float64, lat.Float64},
				},
				Props: map[string]interface{}{
					"fonte":      src,
					"nome":       nome,
					"status":     status,
					"modalidade": mod,
					"geo_source": gs,
					"valor":      ohSafeFloat(val),
				},
			})
		}
	}

	bboxPts := strings.TrimSpace(c.Query("bbox"))
	bboxW, bboxS, bboxE, bboxN, temBboxPts := ohParseBbox(bboxPts)
	addBboxCond := func(table, alias string, where []string, args []interface{}) ([]string, []interface{}) {
		if !temBboxPts {
			return where, args
		}
		latE, lngE := ohExprLatLngAlias(table, alias)
		if latE == "" {
			return where, args
		}
		where = append(where, fmt.Sprintf("%s BETWEEN ? AND ? AND %s BETWEEN ? AND ?", lngE, latE))
		args = append(args, bboxW, bboxE, bboxS, bboxN)
		return where, args
	}

	// MCMV Projetos (Social)
	if (dominio == "social" || dominio == "fontes") && (fonte == "todas" || fonte == "mcmv") && ohTemTabela("v_mcmv_projects") {
		tbl := "v_mcmv_projects"
		if _, err := DuckDB.Exec("SELECT 1 FROM v_mcmv_projects_dedup LIMIT 1"); err == nil {
			tbl = "v_mcmv_projects_dedup"
		}
		latE, lngE := ohExprLatLng("v_mcmv_projects")
		if latE != "" {
			nomeCol := ohPrimeiraCol("v_mcmv_projects", "project_name", "enterprise_name", "municipio")
			if nomeCol == "" {
				nomeCol = "'MCMV'"
			} else {
				nomeCol = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), 'MCMV')", nomeCol)
			}
			modCol := ohPrimeiraCol("v_mcmv_projects", "modality", "modalidade")
			modExpr := "''"
			if modCol != "" {
				modExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), '')", modCol)
			}
			uhExpr := "0"
			if u := ohPrimeiraCol("v_mcmv_projects", "units_contracted"); u != "" {
				uhExpr = fmt.Sprintf("TRY_CAST(%s AS DOUBLE)", u)
			}
			gsExpr := "''"
			if g := ohPrimeiraCol("v_mcmv_projects", "geo_source"); g != "" {
				gsExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), '')", g)
			}
			where := []string{ohFiltroGeoValido("v_mcmv_projects")}
			args := []interface{}{}
			if len(ibge6) == 6 {
				where = append(where, ohExprIBGE6("v_mcmv_projects")+" = ?")
				args = append(args, ibge6)
			} else {
				where, args = addBboxCond("v_mcmv_projects", "", where, args)
			}
			if modalidade != "" && modCol != "" {
				where = append(where, fmt.Sprintf("LOWER(TRIM(CAST(%s AS VARCHAR))) = LOWER(?)", modCol))
				args = append(args, modalidade)
			}
			q := fmt.Sprintf(`SELECT 'MCMV', %s, 'Contratado', %s, %s, %s, %s, %s FROM %s WHERE %s LIMIT %d`,
				nomeCol, modExpr, gsExpr, latE, lngE, uhExpr, tbl, strings.Join(where, " AND "), limite)
			addFromQuery(q, args...)
		}
	}

	// ObrasGov (Social = regex hab, Infra = inverso) — remove pilha de Recife!
	if (dominio == "infra" || dominio == "social" || dominio == "fontes") && (fonte == "todas" || fonte == "obrasgov") && ohTemTabela("v_obrasgov_pe") {
		latE, lngE := ohExprLatLng("v_obrasgov_pe")
		if latE != "" {
			rx := ohRegexObrasGovHab("v_obrasgov_pe")
			condDom := "1=1"
			if dominio == "social" {
				condDom = rx
			} else if dominio == "infra" {
				condDom = "NOT (" + rx + ")"
			}
			nomeCol := ohPrimeiraCol("v_obrasgov_pe", "desc_nome", "tipo_obra", "eixo")
			nomeExpr := "'Obra Federal'"
			if nomeCol != "" {
				nomeExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), 'Obra Federal')", nomeCol)
			}
			sitCol := ohPrimeiraCol("v_obrasgov_pe", "situacao", "status")
			sitExpr := "''"
			if sitCol != "" {
				sitExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), '')", sitCol)
			}
			eixoCol := ohPrimeiraCol("v_obrasgov_pe", "eixo", "tipo_obra")
			eixoExpr := "''"
			if eixoCol != "" {
				eixoExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), '')", eixoCol)
			}
			gsExpr := "''"
			if g := ohPrimeiraCol("v_obrasgov_pe", "geo_source"); g != "" {
				gsExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), '')", g)
			}
			valExpr := "0"
			if v := ohColValorObrasGov(); v != "" {
				valExpr = ohNumBR(v)
			}
			where := []string{ohFiltroGeoValido("v_obrasgov_pe"), ohFiltroObrasGovRecife("v_obrasgov_pe"), condDom}
			args := []interface{}{}
			if len(ibge6) == 6 {
				where = append(where, ohExprIBGE6("v_obrasgov_pe")+" = ?")
				args = append(args, ibge6)
			} else {
				where, args = addBboxCond("v_obrasgov_pe", "", where, args)
			}
			restante := limite - len(features)
			if temBboxPts && (dominio == "infra" || dominio == "social") && restante > 1500 {
				restante = 1500
			}
			if restante > 0 {
				q := fmt.Sprintf(`SELECT 'ObrasGov', %s, %s, %s, %s, %s, %s, %s FROM v_obrasgov_pe WHERE %s LIMIT %d`,
					nomeExpr, sitExpr, eixoExpr, gsExpr, latE, lngE, valExpr, strings.Join(where, " AND "), restante)
				addFromQuery(q, args...)
			}
		}
	}

	// PERPART / REURB (apenas ~48 pontos sub-municipais reais)
	if (dominio == "reurb" || dominio == "fontes") && (fonte == "todas" || fonte == "perpart") && ohTemTabela("v_perpart_pe") {
		latE, lngE := ohExprLatLng("v_perpart_pe")
		if latE != "" {
			nomeCol := ohPrimeiraCol("v_perpart_pe", "local", "nc", "municipio")
			nomeExpr := "'REURB / Morar Bem'"
			if nomeCol != "" {
				nomeExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), 'REURB / Morar Bem')", nomeCol)
			}
			sitCol := ohPrimeiraCol("v_perpart_pe", "situacao", "status_detalhado")
			sitExpr := "''"
			if sitCol != "" {
				sitExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), '')", sitCol)
			}
			gsExpr := "''"
			if g := ohPrimeiraCol("v_perpart_pe", "geo_source"); g != "" {
				gsExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), '')", g)
			}
			titExpr := "0"
			if t := ohPrimeiraCol("v_perpart_pe", "titulos", "regularizacoes"); t != "" {
				titExpr = fmt.Sprintf("TRY_CAST(%s AS DOUBLE)", t)
			}
			where := []string{ohFiltroGeoValido("v_perpart_pe")}
			args := []interface{}{}
			if len(ibge6) == 6 {
				where = append(where, ohExprIBGE6("v_perpart_pe")+" = ?")
				args = append(args, ibge6)
			} else {
				where, args = addBboxCond("v_perpart_pe", "", where, args)
			}
			restante := limite - len(features)
			if restante > 0 {
				q := fmt.Sprintf(`SELECT 'PERPART', %s, %s, 'REURB', %s, %s, %s, %s FROM v_perpart_pe WHERE %s LIMIT %d`,
					nomeExpr, sitExpr, gsExpr, latE, lngE, titExpr, strings.Join(where, " AND "), restante)
				addFromQuery(q, args...)
			}
		}
	}

	// SEHAB / Morar Bem PE (pontos sub-municipais de habitacao_h3_pontos.parquet, quando disponível)
	if dominio == "sehab" && ohTemTabela("v_hab_h3_pontos") {
		latE, lngE := ohExprLatLng("v_hab_h3_pontos")
		if latE != "" {
			where := []string{ohFiltroGeoValido("v_hab_h3_pontos")}
			args := []interface{}{}
			if len(ibge6) == 6 {
				where = append(where, ohExprIBGE6("v_hab_h3_pontos")+" = ?")
				args = append(args, ibge6)
			} else {
				where, args = addBboxCond("v_hab_h3_pontos", "", where, args)
			}
			nomeCol := ohPrimeiraCol("v_hab_h3_pontos", "localidade", "iniciativa", "municipio")
			nomeExpr := "'SEHAB / Morar Bem PE'"
			if nomeCol != "" {
				nomeExpr = fmt.Sprintf("COALESCE(NULLIF(TRIM(CAST(%s AS VARCHAR)), ''), 'SEHAB / Morar Bem PE')", nomeCol)
			}
			sitCol := ohPrimeiraCol("v_hab_h3_pontos", "status")
			sitExpr := "''"
			if sitCol != "" {
				sitExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), '')", sitCol)
			}
			iniCol := ohPrimeiraCol("v_hab_h3_pontos", "iniciativa", "fonte")
			iniExpr := "''"
			if iniCol != "" {
				iniExpr = fmt.Sprintf("COALESCE(CAST(%s AS VARCHAR), '')", iniCol)
			}
			q := fmt.Sprintf(`SELECT 'SEHAB', %s, %s, %s, 'sehab_h3', %s, %s, 0 FROM v_hab_h3_pontos WHERE %s LIMIT %d`,
				nomeExpr, sitExpr, iniExpr, latE, lngE, strings.Join(where, " AND "), limite)
			addFromQuery(q, args...)
		}
	}

	// CNO (somente quando há bbox ou ibge6 para manter performance — zoom >= 10)
	// Habitação (social/mercado): 4 destinações residenciais × (Obra Nova / Existente / Reforma).
	// Infra (obras públicas): apenas CNAE 4213-8/00 (obras de urbanização) × (Obra Nova / Existente / Reforma).
	cnoCfg := ohResolverFonteCNO()
	cnoColCNAE := ohColCNAE()
	if (dominio == "mercado" || dominio == "social" || dominio == "infra" || fonte == "cno") &&
		(cnoCfg.fonte == "v_cno_pe" || cnoCfg.fonte == "v_cno_pe+v_cno_areas_pe") &&
		(temBboxPts || len(ibge6) == 6) {
		latE, lngE := ohExprLatLngAlias("v_cno_pe", "c")
		if latE != "" {
			where := []string{ohFiltroGeoValidoAlias("v_cno_pe", "c")}
			args := []interface{}{}
			if len(ibge6) == 6 {
				where = append(where, ohExprIBGE6Alias("v_cno_pe", "c")+" = ?")
				args = append(args, ibge6)
			} else {
				where, args = addBboxCond("v_cno_pe", "c", where, args)
			}
			restante := limite - len(features)
			if restante > 2000 {
				restante = 2000
			}
			if restante > 0 {
				gsExpr := "''"
				if g := ohPrimeiraCol("v_cno_pe", "geo_source"); g != "" {
					gsExpr = fmt.Sprintf("COALESCE(CAST(c.%s AS VARCHAR), '')", g)
				}
				var q string
				if dominio == "infra" {
					if cnoColCNAE != "" {
						cnaeNorm := fmt.Sprintf("REPLACE(REPLACE(REPLACE(TRIM(CAST(%s AS VARCHAR)), '-', ''), '/', ''), '.', '')", cnoColCNAE)
						catJoin := ""
						if cnoCfg.catCol != "" && ohTemTabela("v_cno_areas_pe") {
							catJoin = "INNER JOIN (SELECT DISTINCT TRIM(CAST(cno AS VARCHAR)) AS cno_k FROM v_cno_areas_pe WHERE LOWER(TRIM(CAST(" + cnoCfg.catCol + " AS VARCHAR))) IN ('obra nova', 'existente', 'reforma')) ar ON TRIM(CAST(c.cno AS VARCHAR)) = ar.cno_k"
						}
						q = fmt.Sprintf(`
							SELECT 'CNO', 'Obra de Urbanização (4213-8/00)', 'Registrada', 'CNAE 4213-8/00', %s, %s, %s, 0
							FROM v_cno_pe c
							INNER JOIN (
								SELECT DISTINCT TRIM(CAST(cno AS VARCHAR)) AS cno_k
								FROM v_cno_cnaes_pe
								WHERE %s LIKE '4213800%%'
							) cn ON TRIM(CAST(c.cno AS VARCHAR)) = cn.cno_k
							%s
							WHERE %s
							LIMIT %d
						`, gsExpr, latE, lngE, cnaeNorm, catJoin, strings.Join(where, " AND "), restante)
					}
				} else if cnoCfg.usaJoin {
					destSub := fmt.Sprintf("LOWER(TRIM(CAST(%s AS VARCHAR)))", cnoCfg.destCol)
					destCond := ohCNOWhereDominio(destSub, dominio)
					if cnoCfg.catCol != "" {
						destCond += fmt.Sprintf(" AND LOWER(TRIM(CAST(%s AS VARCHAR))) IN ('obra nova', 'existente', 'reforma')", cnoCfg.catCol)
					}
					q = fmt.Sprintf(`
						SELECT 'CNO', a.dest_lbl, 'Registrada', a.cat_lbl, %s, %s, %s, 0
						FROM v_cno_pe c
						INNER JOIN (
							SELECT TRIM(CAST(cno AS VARCHAR)) AS cno_k,
								MIN(COALESCE(NULLIF(TRIM(CAST(%s AS VARCHAR)), ''), 'Obra CNO')) AS dest_lbl,
								%s AS cat_lbl
							FROM v_cno_areas_pe
							WHERE %s
							GROUP BY 1
						) a ON TRIM(CAST(c.cno AS VARCHAR)) = a.cno_k
						WHERE %s
						LIMIT %d
					`, gsExpr, latE, lngE, cnoCfg.destCol, func() string {
						if cnoCfg.catCol != "" {
							return fmt.Sprintf("MIN(COALESCE(NULLIF(TRIM(CAST(%s AS VARCHAR)), ''), ''))", cnoCfg.catCol)
						}
						return "''"
					}(), destCond, strings.Join(where, " AND "), restante)
				} else {
					destExpr := ohCNODestExpr(cnoCfg)
					where = append(where, ohCNOWhereDominio(destExpr, dominio), ohCNOCatCondPermitidas(cnoCfg))
					nomeExpr := fmt.Sprintf("COALESCE(NULLIF(TRIM(CAST(c.%s AS VARCHAR)), ''), 'Obra CNO')", cnoCfg.destCol)
					q = fmt.Sprintf(`
						SELECT 'CNO', %s, 'Registrada', %s, %s, %s, %s, 0
						FROM v_cno_pe c
						WHERE %s
						LIMIT %d
					`, nomeExpr, nomeExpr, gsExpr, latE, lngE, strings.Join(where, " AND "), restante)
				}
				if q != "" {
					addFromQuery(q, args...)
				}
			}
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"type":      "FeatureCollection",
		"features":  features,
		"total":     len(features),
		"truncado":  len(features) >= limite,
		"dominio":   dominio,
		"cno_fonte": cnoCfg.fonte,
	})
}

// GetObrasHabH3 retorna os hexágonos H3 res 8 APENAS recortados por ibge6/ibge7 ou bbox (Cenário 1),
// enviando somente as colunas do domínio e do quintil selecionados.
func GetObrasHabH3(c *gin.Context) {
	if DuckDB == nil || !ohTemTabela("v_painel_obras_h3") {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Painel H3 de Obras & Habitação indisponível."})
		return
	}

	dominio := strings.ToLower(strings.TrimSpace(c.DefaultQuery("dominio", "social")))
	quintilModo := strings.ToLower(strings.TrimSpace(c.DefaultQuery("quintil", "pe")))
	fcu := strings.TrimSpace(c.Query("fcu"))
	rural := strings.ToLower(strings.TrimSpace(c.DefaultQuery("rural", "todos")))
	descompasso := strings.TrimSpace(c.Query("descompasso"))
	ibge := strings.TrimSpace(c.Query("ibge6"))
	if ibge == "" {
		ibge = strings.TrimSpace(c.Query("ibge7"))
	}
	bboxStr := strings.TrimSpace(c.Query("bbox"))

	if len(ibge) < 6 && bboxStr == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Informe ibge6/ibge7 ou bbox=oeste,sul,leste,norte para consultar H3 res 8."})
		return
	}

	qCol := "quintil_pe"
	switch quintilModo {
	case "rd":
		if ohTemCol("v_painel_obras_h3", "quintil_rd") {
			qCol = "quintil_rd"
		}
	case "mun":
		if ohTemCol("v_painel_obras_h3", "quintil_mun") {
			qCol = "quintil_mun"
		}
	}

	where := []string{"1=1"}
	args := []interface{}{}

	if len(ibge) >= 6 {
		where = append(where, ohExprIBGE6("v_painel_obras_h3")+" = ?")
		args = append(args, ibge[:6])
	} else {
		partes := strings.Split(bboxStr, ",")
		if len(partes) != 4 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "bbox inválido. Use oeste,sul,leste,norte."})
			return
		}
		vals := make([]float64, 4)
		for i := 0; i < 4; i++ {
			v, err := strconv.ParseFloat(strings.TrimSpace(partes[i]), 64)
			if err != nil {
				c.JSON(http.StatusBadRequest, gin.H{"error": "bbox contém valor não numérico."})
				return
			}
			vals[i] = v
		}
		if ohTemCol("v_painel_obras_h3", "lat") && ohTemCol("v_painel_obras_h3", "lng") {
			where = append(where, "TRY_CAST(lng AS DOUBLE) BETWEEN ? AND ? AND TRY_CAST(lat AS DOUBLE) BETWEEN ? AND ?")
			args = append(args, vals[0], vals[2], vals[1], vals[3])
		}
	}

	if fcu == "1" && ohTemCol("v_painel_obras_h3", "flag_fcu") {
		where = append(where, ohBoolExpr("flag_fcu"))
	}
	if rural == "rural" && ohTemCol("v_painel_obras_h3", "flag_rural") {
		where = append(where, ohBoolExpr("flag_rural"))
	} else if rural == "urbano" && ohTemCol("v_painel_obras_h3", "flag_rural") {
		where = append(where, "NOT ("+ohBoolExpr("flag_rural")+")")
	}
	if descompasso == "1" && ohTemCol("v_painel_obras_h3", "flag_descompasso_rd_q12") {
		where = append(where, ohBoolExpr("flag_descompasso_rd_q12"))
	}

	colSel := []string{"CAST(id_hex AS VARCHAR) AS id_hex", ohQuintilIntExpr(qCol) + " AS q"}
	optCols := []string{"name_muni", "municipio", "pop_ph", "avg_inc_resp", "flag_fcu", "n_fcus", "flag_rural", "situacao", "flag_descompasso_rd_q12", "n_fontes_obras_ativas", "n_escolas", "n_hospitais_sus", "n_sistemas_compesa", "censo_dom_v00001", "censo_dom_v00002", "via_prop_problema"}
	switch dominio {
	case "social":
		optCols = append(optCols, "mcmv_proj_n", "mcmv_uh_contratadas", "mcmv_uh_entregues", "sehab_n", "sehab_uh", "cehab_habitacao", "cno_resid_pop")
	case "sehab":
		optCols = append(optCols, "sehab_n", "sehab_uh")
	case "mercado":
		optCols = append(optCols, "cno_resid_unifam", "cno_resid_multifam")
	case "infra":
		optCols = append(optCols, "obrasgov_n", "obrasgov_em_exec", "obrasgov_concluidas", "obrasgov_paralisadas", "cehab_obras", "cehab_habitacao", "cno_comercial", "cno_industrial")
	case "reurb":
		optCols = append(optCols, "perpart_n", "perpart_titulos", "perpart_concluidas")
	}
	for _, col := range optCols {
		if ohTemCol("v_painel_obras_h3", col) {
			colSel = append(colSel, col)
		}
	}

	const maxCells = 8000
	q := fmt.Sprintf("SELECT %s FROM v_painel_obras_h3 WHERE %s LIMIT %d",
		strings.Join(colSel, ", "), strings.Join(where, " AND "), maxCells+1)
	rows, err := ohQueryMaps(q, args...)
	if err != nil {
		log.Printf("⚠️ [Obras & Hab.] Erro ao consultar H3: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Erro ao consultar malha H3."})
		return
	}
	truncado := len(rows) > maxCells
	if truncado {
		rows = rows[:maxCells]
	}

	celulas := make(map[string]map[string]interface{}, len(rows))
	for _, r := range rows {
		id, _ := r["id_hex"].(string)
		if id == "" {
			continue
		}
		delete(r, "id_hex")
		celulas[id] = r
	}

	c.JSON(http.StatusOK, gin.H{
		"dominio":   dominio,
		"quintil":   quintilModo,
		"total":     len(celulas),
		"truncado":  truncado,
		"hexagonos": celulas,
	})
}

// GetObrasHabH3Resumo devolve a tabela Q1–Q5 agregada dinamicamente no DuckDB para o quintil e filtros escolhidos,
// aceitando recorte opcional por RD ou Município e calculando a reclassificação territorial (PE -> RD / Mun.).
func GetObrasHabH3Resumo(c *gin.Context) {
	if DuckDB == nil || !ohTemTabela("v_painel_obras_h3") {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Painel H3 indisponível."})
		return
	}
	quintilModo := strings.ToLower(strings.TrimSpace(c.DefaultQuery("quintil", "pe")))
	dominio := strings.ToLower(strings.TrimSpace(c.DefaultQuery("dominio", "social")))
	fcu := strings.TrimSpace(c.Query("fcu"))
	rural := strings.ToLower(strings.TrimSpace(c.DefaultQuery("rural", "todos")))
	descompasso := strings.TrimSpace(c.Query("descompasso"))
	rd := strings.TrimSpace(c.Query("rd"))
	ibge := strings.TrimSpace(c.Query("ibge6"))
	if ibge == "" {
		ibge = strings.TrimSpace(c.Query("ibge7"))
	}
	if len(ibge) > 6 {
		ibge = ibge[:6]
	}

	qCol := "quintil_pe"
	if quintilModo == "rd" && ohTemCol("v_painel_obras_h3", "quintil_rd") {
		qCol = "quintil_rd"
	} else if quintilModo == "mun" && ohTemCol("v_painel_obras_h3", "quintil_mun") {
		qCol = "quintil_mun"
	}

	metricExpr := "COALESCE(TRY_CAST(n_fontes_obras_ativas AS DOUBLE), 0)"
	switch dominio {
	case "social":
		metricExpr = "COALESCE(TRY_CAST(mcmv_proj_n AS DOUBLE), 0) + COALESCE(TRY_CAST(sehab_n AS DOUBLE), 0) + COALESCE(TRY_CAST(cehab_habitacao AS DOUBLE), 0)"
	case "sehab":
		metricExpr = "COALESCE(TRY_CAST(sehab_n AS DOUBLE), 0)"
	case "mercado":
		metricExpr = "COALESCE(TRY_CAST(cno_resid_unifam AS DOUBLE), 0) + COALESCE(TRY_CAST(cno_resid_multifam AS DOUBLE), 0)"
	case "infra":
		metricExpr = "COALESCE(TRY_CAST(obrasgov_n AS DOUBLE), 0) + GREATEST(0, COALESCE(TRY_CAST(cehab_obras AS DOUBLE), 0) - COALESCE(TRY_CAST(cehab_habitacao AS DOUBLE), 0))"
	case "reurb":
		metricExpr = "COALESCE(TRY_CAST(perpart_n AS DOUBLE), 0)"
	}

	qInt := ohQuintilIntExpr(qCol)
	where := []string{qInt + " BETWEEN 1 AND 5"}
	args := []interface{}{}
	if len(ibge) == 6 {
		where = append(where, ohExprIBGE6("v_painel_obras_h3")+" = ?")
		args = append(args, ibge)
	} else if rd != "" {
		if rdCol := ohPrimeiraCol("v_painel_obras_h3", "regiao_de_desenvolvimento", "rd"); rdCol != "" {
			where = append(where, fmt.Sprintf("LOWER(TRIM(COALESCE(CAST(%s AS VARCHAR), ''))) = LOWER(TRIM(?))", rdCol))
			args = append(args, rd)
		} else {
			where = append(where, ohExprIBGE6("v_painel_obras_h3")+" IN (SELECT ibge6_clean FROM v_demografia WHERE LOWER(TRIM(COALESCE(regiao_de_desenvolvimento, ''))) = LOWER(TRIM(?)))")
			args = append(args, rd)
		}
	}
	if fcu == "1" && ohTemCol("v_painel_obras_h3", "flag_fcu") {
		where = append(where, ohBoolExpr("flag_fcu"))
	}
	if rural == "rural" && ohTemCol("v_painel_obras_h3", "flag_rural") {
		where = append(where, ohBoolExpr("flag_rural"))
	} else if rural == "urbano" && ohTemCol("v_painel_obras_h3", "flag_rural") {
		where = append(where, "NOT ("+ohBoolExpr("flag_rural")+")")
	}
	if descompasso == "1" && ohTemCol("v_painel_obras_h3", "flag_descompasso_rd_q12") {
		where = append(where, ohBoolExpr("flag_descompasso_rd_q12"))
	}

	fcuFlag := "FALSE"
	if ohTemCol("v_painel_obras_h3", "flag_fcu") {
		fcuFlag = ohBoolExpr("flag_fcu")
	}
	rurFlag := "FALSE"
	if ohTemCol("v_painel_obras_h3", "flag_rural") {
		rurFlag = ohBoolExpr("flag_rural")
	}
	rendaMinExpr, rendaMaxExpr := "NULL", "NULL"
	if ohTemCol("v_painel_obras_h3", "avg_inc_resp") {
		incPos := "CASE WHEN TRY_CAST(avg_inc_resp AS DOUBLE) > 0 THEN TRY_CAST(avg_inc_resp AS DOUBLE) END"
		rendaMinExpr = fmt.Sprintf("MIN(%s)", incPos)
		rendaMaxExpr = fmt.Sprintf("MAX(%s)", incPos)
	}

	q := fmt.Sprintf(`
		SELECT %s AS quintil,
			COUNT(*) AS celulas,
			COALESCE(SUM(TRY_CAST(pop_ph AS DOUBLE)), 0) AS populacao,
			COALESCE(SUM(CASE WHEN %s THEN TRY_CAST(pop_ph AS DOUBLE) ELSE 0 END), 0) AS pop_fcu,
			COALESCE(SUM(CASE WHEN %s THEN TRY_CAST(pop_ph AS DOUBLE) ELSE 0 END), 0) AS pop_rural,
			COALESCE(SUM(%s), 0) AS registros_dominio,
			COALESCE(SUM(CASE WHEN %s THEN %s ELSE 0 END), 0) AS registros_fcu,
			COALESCE(SUM(CASE WHEN %s THEN %s ELSE 0 END), 0) AS registros_rural,
			%s AS renda_min,
			%s AS renda_max
		FROM v_painel_obras_h3
		WHERE %s
		GROUP BY 1
		ORDER BY 1
	`, qInt, fcuFlag, rurFlag, metricExpr, fcuFlag, metricExpr, rurFlag, metricExpr, rendaMinExpr, rendaMaxExpr, strings.Join(where, " AND "))

	rows, err := ohQueryMaps(q, args...)
	if err != nil {
		log.Printf("⚠️ [Obras & Hab.] Erro ao agregar quintis H3: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Erro ao agregar quintis H3."})
		return
	}

	// Reclassificação PE -> RD (ou PE -> Mun.): mede o impacto real de trocar a régua estadual pela local
	var recl gin.H
	compModo := "rd"
	compCol := "quintil_rd"
	if quintilModo == "mun" && ohTemCol("v_painel_obras_h3", "quintil_mun") {
		compModo = "mun"
		compCol = "quintil_mun"
	}
	if ohTemCol("v_painel_obras_h3", "quintil_pe") && ohTemCol("v_painel_obras_h3", compCol) {
		qPE := ohQuintilIntExpr("quintil_pe")
		qCmp := ohQuintilIntExpr(compCol)
		descExpr := "0"
		if ohTemCol("v_painel_obras_h3", "flag_descompasso_rd_q12") {
			descExpr = "SUM(CASE WHEN " + ohBoolExpr("flag_descompasso_rd_q12") + " THEN 1 ELSE 0 END)"
		}
		var hTot, hQ12PE, hQ12Cmp, hEntram, hSaem, hDesc sql.NullInt64
		var rQ12PE, rQ12Cmp, rEntram, rSaem sql.NullFloat64
		qRecl := fmt.Sprintf(`
			SELECT
				COUNT(*),
				COALESCE(SUM(CASE WHEN %s IN (1, 2) THEN 1 ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN %s IN (1, 2) THEN 1 ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN %s >= 3 AND %s IN (1, 2) THEN 1 ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN %s IN (1, 2) AND %s >= 3 THEN 1 ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN %s IN (1, 2) THEN %s ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN %s IN (1, 2) THEN %s ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN %s >= 3 AND %s IN (1, 2) THEN %s ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN %s IN (1, 2) AND %s >= 3 THEN %s ELSE 0 END), 0),
				COALESCE(%s, 0)
			FROM v_painel_obras_h3
			WHERE %s AND %s BETWEEN 1 AND 5 AND %s BETWEEN 1 AND 5
		`, qPE, qCmp, qPE, qCmp, qPE, qCmp,
			qPE, metricExpr, qCmp, metricExpr, qPE, qCmp, metricExpr, qPE, qCmp, metricExpr,
			descExpr, strings.Join(where, " AND "), qPE, qCmp)
		if err := DuckDB.QueryRow(qRecl, args...).Scan(
			&hTot, &hQ12PE, &hQ12Cmp, &hEntram, &hSaem,
			&rQ12PE, &rQ12Cmp, &rEntram, &rSaem, &hDesc,
		); err == nil {
			recl = gin.H{
				"comparado_com":      compModo,
				"hex_total":          ohSafeInt(hTot),
				"hex_q12_pe":         ohSafeInt(hQ12PE),
				"hex_q12_local":      ohSafeInt(hQ12Cmp),
				"hex_entram_q12":     ohSafeInt(hEntram),
				"hex_saem_q12":       ohSafeInt(hSaem),
				"reg_q12_pe":         ohSafeFloat(rQ12PE),
				"reg_q12_local":      ohSafeFloat(rQ12Cmp),
				"reg_entram_q12":     ohSafeFloat(rEntram),
				"reg_saem_q12":       ohSafeFloat(rSaem),
				"hex_descompasso_rd": ohSafeInt(hDesc),
			}
		} else {
			log.Printf("⚠️ [Obras & Hab.] Erro reclassificação H3: %v", err)
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"quintil_modo":    quintilModo,
		"dominio":         dominio,
		"rd":              rd,
		"ibge6":           ibge,
		"quintis":         rows,
		"reclassificacao": recl,
	})
}

// GetObrasHabMunicipio retorna resumo leve por fonte (sem soma cruzada) para a Ficha Municipal.
func GetObrasHabMunicipio(c *gin.Context) {
	if DuckDB == nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Base analítica indisponível."})
		return
	}
	ibge6 := strings.TrimSpace(c.Param("ibge6"))
	if len(ibge6) > 6 {
		ibge6 = ibge6[:6]
	}
	if len(ibge6) != 6 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Código IBGE6 inválido."})
		return
	}
	anoIni := strings.TrimSpace(c.Query("ano_ini"))
	anoFim := strings.TrimSpace(c.Query("ano_fim"))

	resp := gin.H{
		"ibge6":           ibge6,
		"ano_ini":         anoIni,
		"ano_fim":         anoFim,
		"disponibilidade": ohDisponibilidadeMap(),
		"notas":           ohNotasObrigatorias(),
	}

	// 1. MCMV Projetos (deduplicado) + quebras por modalidade e agente financeiro + todas as métricas de UH
	if ohTemTabela("v_mcmv_projects") {
		tbl := "v_mcmv_projects"
		if _, err := DuckDB.Exec("SELECT 1 FROM v_mcmv_projects_dedup LIMIT 1"); err == nil {
			tbl = "v_mcmv_projects_dedup"
		}
		expr := ohExprIBGE6("v_mcmv_projects")
		wMCMV := []string{expr + " = ?"}
		aMCMV := []interface{}{ibge6}
		if anoExpr := ohAnoExpr("v_mcmv_projects", "", ohColAnoMCMV()); anoExpr != "" {
			if wA, aA := ohFiltroAno(anoExpr, anoIni, anoFim); len(wA) > 0 {
				wMCMV = append(wMCMV, wA...)
				aMCMV = append(aMCMV, aA...)
			}
		}
		sumExpr := func(col string) string {
			if col == "" {
				return "0"
			}
			return fmt.Sprintf("COALESCE(SUM(TRY_CAST(%s AS DOUBLE)), 0)", col)
		}
		uhPendExpr := sumExpr(ohPrimeiraCol("v_mcmv_projects", "units_outstanding"))
		uhCancExpr := sumExpr(ohPrimeiraCol("v_mcmv_projects", "units_cancelled"))
		desembExpr := sumExpr(ohPrimeiraCol("v_mcmv_projects", "amount_disbursed"))
		var n int64
		var uhC, uhE, uhP, uhX, val, desemb sql.NullFloat64
		if err := DuckDB.QueryRow(fmt.Sprintf(`
			SELECT COUNT(*),
				COALESCE(SUM(TRY_CAST(units_contracted AS DOUBLE)), 0),
				COALESCE(SUM(TRY_CAST(units_delivered AS DOUBLE)), 0),
				%s, %s,
				COALESCE(SUM(TRY_CAST(amount_contracted AS DOUBLE)), 0),
				%s
			FROM %s WHERE %s
		`, uhPendExpr, uhCancExpr, desembExpr, tbl, strings.Join(wMCMV, " AND ")), aMCMV...).Scan(&n, &uhC, &uhE, &uhP, &uhX, &val, &desemb); err != nil {
			log.Printf("⚠️ [Obras & Hab.] Erro MCMV mun %s: %v", ibge6, err)
		}

		mods := []map[string]interface{}{}
		if modCol := ohPrimeiraCol("v_mcmv_projects", "modality", "modalidade"); modCol != "" {
			mods, _ = ohQueryMaps(fmt.Sprintf(`
				SELECT COALESCE(NULLIF(TRIM(CAST(%s AS VARCHAR)), ''), 'Não informada') AS modalidade,
					COUNT(*) AS projetos,
					COALESCE(SUM(TRY_CAST(units_contracted AS DOUBLE)), 0) AS uh_contratadas,
					COALESCE(SUM(TRY_CAST(units_delivered AS DOUBLE)), 0) AS uh_entregues,
					%s AS uh_pendentes,
					%s AS uh_canceladas,
					COALESCE(SUM(TRY_CAST(amount_contracted AS DOUBLE)), 0) AS valor_contratado
				FROM %s WHERE %s
				GROUP BY 1 ORDER BY 3 DESC
			`, modCol, uhPendExpr, uhCancExpr, tbl, strings.Join(wMCMV, " AND ")), aMCMV...)
		}

		agentes := []map[string]interface{}{}
		if ohPrimeiraCol("v_mcmv_projects", "financial_agent", "agente_financeiro") != "" {
			agentes, _ = ohQueryMaps(fmt.Sprintf(`
				SELECT %s AS agente,
					COUNT(*) AS projetos,
					COALESCE(SUM(TRY_CAST(units_contracted AS DOUBLE)), 0) AS uh_contratadas,
					COALESCE(SUM(TRY_CAST(units_delivered AS DOUBLE)), 0) AS uh_entregues,
					COALESCE(SUM(TRY_CAST(amount_contracted AS DOUBLE)), 0) AS valor_contratado
				FROM %s WHERE %s
				GROUP BY 1 ORDER BY 3 DESC
			`, ohMCMVNomalizarAgenteExpr(""), tbl, strings.Join(wMCMV, " AND ")), aMCMV...)
		}

		resp["mcmv_projetos"] = gin.H{
			"projetos":           n,
			"uh_contratadas":     ohSafeFloat(uhC),
			"uh_entregues":       ohSafeFloat(uhE),
			"uh_pendentes":       ohSafeFloat(uhP),
			"uh_canceladas":      ohSafeFloat(uhX),
			"valor_contratado":   ohSafeFloat(val),
			"valor_desembolsado": ohSafeFloat(desemb),
			"por_modalidade":     mods,
			"por_agente":         agentes,
		}
	}

	// 2. MCMV Financiamento (série anual do summary — leve!)
	if ohTemTabela("v_mcmv_fin_summary") {
		anoExpr := ohAnoExpr("v_mcmv_fin_summary", "", ohColAnoMCMVFin())
		if anoExpr != "" {
			wFin := []string{ohExprIBGE6("v_mcmv_fin_summary") + " = ?", anoExpr + " IS NOT NULL"}
			aFin := []interface{}{ibge6}
			if wA, aA := ohFiltroAno(anoExpr, anoIni, anoFim); len(wA) > 0 {
				wFin = append(wFin, wA...)
				aFin = append(aFin, aA...)
			}
			serie, _ := ohQueryMaps(fmt.Sprintf(`
				SELECT %s AS ano,
					COALESCE(SUM(TRY_CAST(units_financed AS DOUBLE)), 0) AS unidades,
					COALESCE(SUM(TRY_CAST(amount_financed AS DOUBLE)), 0) AS valor_financiado,
					COALESCE(SUM(TRY_CAST(subsidy_total AS DOUBLE)), 0) AS subsidio_total
				FROM v_mcmv_fin_summary
				WHERE %s
				GROUP BY 1 ORDER BY 1 ASC
			`, anoExpr, strings.Join(wFin, " AND ")), aFin...)
			resp["mcmv_financiamento_serie"] = serie
		}
	}

	// 3. SEHAB
	if ohTemTabela("v_sehab_hab") {
		var n int64
		var uh sql.NullFloat64
		_ = DuckDB.QueryRow(fmt.Sprintf(`SELECT COUNT(*), COALESCE(SUM(TRY_CAST(uh AS DOUBLE)), 0) FROM v_sehab_hab WHERE %s = ?`,
			ohExprIBGE6("v_sehab_hab")), ibge6).Scan(&n, &uh)
		resp["sehab"] = gin.H{"projetos": n, "uh": ohSafeFloat(uh)}
	}

	// 4. PERPART / REURB (sinaliza baixa completude espacial!)
	if ohTemTabela("v_perpart_pe") {
		var n int64
		var tit, mul sql.NullFloat64
		titCol := ohPrimeiraCol("v_perpart_pe", "titulos", "regularizacoes")
		titExpr := "0"
		if titCol != "" {
			titExpr = fmt.Sprintf("COALESCE(SUM(TRY_CAST(%s AS DOUBLE)), 0)", titCol)
		}
		mulExpr := "0"
		if ohTemCol("v_perpart_pe", "mulheres") {
			mulExpr = "COALESCE(SUM(TRY_CAST(mulheres AS DOUBLE)), 0)"
		}
		_ = DuckDB.QueryRow(fmt.Sprintf(`SELECT COUNT(*), %s, %s FROM v_perpart_pe WHERE %s = ?`,
			titExpr, mulExpr, ohExprIBGE6("v_perpart_pe")), ibge6).Scan(&n, &tit, &mul)
		resp["perpart"] = gin.H{
			"registros":                 n,
			"titulos":                   ohSafeFloat(tit),
			"mulheres":                  ohSafeFloat(mul),
			"baixa_completude_espacial": true,
		}
	}

	// 5. CNO — SOMENTE 4 destinações residenciais × (Obra Nova / Existente / Reforma) + Urbanização (CNAE 4213-8/00)
	cnoCfg := ohResolverFonteCNO()
	cnoColAno := ohColAnoCNO()
	cnoColCNAE := ohColCNAE()
	cnoFiltroAnoAtivo := false
	resp["cno_fonte"] = cnoCfg.fonte
	if cnoCfg.fonte == "v_cno_pe" || cnoCfg.fonte == "v_cno_pe+v_cno_areas_pe" {
		wCNO := []string{ohExprIBGE6Alias("v_cno_pe", "c") + " = ?", ohCNOCatCondPermitidas(cnoCfg)}
		aCNO := []interface{}{ibge6}
		if cnoColAno != "" {
			if anoCNO := ohAnoExpr("v_cno_pe", "c", cnoColAno); anoCNO != "" {
				cnoFiltroAnoAtivo = true
				if wA, aA := ohFiltroAno(anoCNO, anoIni, anoFim); len(wA) > 0 {
					wCNO = append(wCNO, wA...)
					aCNO = append(aCNO, aA...)
				}
			}
		}
		destExpr := ohCNODestExpr(cnoCfg)
		catExpr := ohCNOCatExpr(cnoCfg)
		keyExpr := ohCNOKeyExpr(cnoCfg)
		fromSQL := "v_cno_pe c"
		if cnoCfg.usaJoin {
			fromSQL = "v_cno_pe c INNER JOIN v_cno_areas_pe a ON TRIM(CAST(c.cno AS VARCHAR)) = TRIM(CAST(a.cno AS VARCHAR))"
		}
		cntExpr := func(cond string) string {
			if cnoCfg.usaJoin && keyExpr != "1" {
				return fmt.Sprintf("COUNT(DISTINCT CASE WHEN %s THEN %s END)", cond, keyExpr)
			}
			return fmt.Sprintf("SUM(CASE WHEN %s THEN 1 ELSE 0 END)", cond)
		}
		var pop, casaP, conjP, uni, multi sql.NullInt64
		var pN, pE, pR, mN, mE, mR sql.NullInt64
		var aPop, aUni, aMulti sql.NullFloat64
		condPop := destExpr + " IN ('casa popular', 'conjunto habitacional popular')"
		condCasaP := destExpr + " = 'casa popular'"
		condConjP := destExpr + " = 'conjunto habitacional popular'"
		condUni := destExpr + " = 'residencial unifamiliar'"
		condMulti := destExpr + " = 'residencial multifamiliar'"
		condMerc := destExpr + " IN ('residencial unifamiliar', 'residencial multifamiliar')"

		qCnt := fmt.Sprintf(`
			SELECT %s, %s, %s, %s, %s
			FROM %s
			WHERE %s AND %s
		`, cntExpr(condPop), cntExpr(condCasaP), cntExpr(condConjP), cntExpr(condUni), cntExpr(condMulti),
			fromSQL, strings.Join(wCNO, " AND "), ohCNODestResidencialCond(destExpr))
		if err := DuckDB.QueryRow(qCnt, aCNO...).Scan(&pop, &casaP, &conjP, &uni, &multi); err != nil {
			log.Printf("⚠️ [Obras & Hab.] Erro CNO contagem mun %s (%s): %v", ibge6, cnoCfg.fonte, err)
		}

		if catExpr != "" {
			qCat := fmt.Sprintf(`
				SELECT %s, %s, %s, %s, %s, %s
				FROM %s
				WHERE %s AND %s
			`,
				cntExpr(condPop+" AND "+catExpr+" = 'obra nova'"),
				cntExpr(condPop+" AND "+catExpr+" = 'existente'"),
				cntExpr(condPop+" AND "+catExpr+" = 'reforma'"),
				cntExpr(condMerc+" AND "+catExpr+" = 'obra nova'"),
				cntExpr(condMerc+" AND "+catExpr+" = 'existente'"),
				cntExpr(condMerc+" AND "+catExpr+" = 'reforma'"),
				fromSQL, strings.Join(wCNO, " AND "), ohCNODestResidencialCond(destExpr))
			if err := DuckDB.QueryRow(qCat, aCNO...).Scan(&pN, &pE, &pR, &mN, &mE, &mR); err != nil {
				log.Printf("⚠️ [Obras & Hab.] Erro CNO categorias mun %s: %v", ibge6, err)
			}
		}

		// Área winsorizada (LEAST 100.000 m²/obra quando a coluna é area crua)
		if cnoCfg.joinAreas && cnoCfg.areaCol != "" {
			areaFrom := "v_cno_pe c INNER JOIN v_cno_areas_pe a ON TRIM(CAST(c.cno AS VARCHAR)) = TRIM(CAST(a.cno AS VARCHAR))"
			areaDest := fmt.Sprintf("LOWER(TRIM(CAST(a.%s AS VARCHAR)))", cnoCfg.destCol)
			if !cnoCfg.usaJoin {
				areaDest = destExpr
			}
			areaExpr := ohCNOAreaExpr(cnoCfg)
			qArea := fmt.Sprintf(`
				SELECT
					COALESCE(SUM(CASE WHEN %s THEN %s ELSE 0 END), 0),
					COALESCE(SUM(CASE WHEN %s THEN %s ELSE 0 END), 0),
					COALESCE(SUM(CASE WHEN %s THEN %s ELSE 0 END), 0)
				FROM %s
				WHERE %s AND %s
			`,
				strings.ReplaceAll(condPop, destExpr, areaDest), areaExpr,
				strings.ReplaceAll(condUni, destExpr, areaDest), areaExpr,
				strings.ReplaceAll(condMulti, destExpr, areaDest), areaExpr,
				areaFrom, strings.Join(wCNO, " AND "), ohCNODestResidencialCond(areaDest))
			if err := DuckDB.QueryRow(qArea, aCNO...).Scan(&aPop, &aUni, &aMulti); err != nil {
				log.Printf("⚠️ [Obras & Hab.] Erro CNO área wins mun %s: %v", ibge6, err)
			}
		}

		// Urbanização (apenas CNAE 4213-8/00 + Obra Nova / Existente / Reforma)
		var urbTot, urbNova, urbExist, urbRef sql.NullInt64
		if cnoColCNAE != "" {
			wUrb := []string{ohExprIBGE6Alias("v_cno_pe", "c") + " = ?"}
			aUrb := []interface{}{ibge6}
			if cnoColAno != "" {
				if anoCNO := ohAnoExpr("v_cno_pe", "c", cnoColAno); anoCNO != "" {
					if wA, aA := ohFiltroAno(anoCNO, anoIni, anoFim); len(wA) > 0 {
						wUrb = append(wUrb, wA...)
						aUrb = append(aUrb, aA...)
					}
				}
			}
			cnaeNorm := fmt.Sprintf("REPLACE(REPLACE(REPLACE(TRIM(CAST(%s AS VARCHAR)), '-', ''), '/', ''), '.', '')", cnoColCNAE)
			areaJoinUrb := ""
			catExprUrb := "''"
			if cnoCfg.catCol != "" && ohTemTabela("v_cno_areas_pe") {
				areaJoinUrb = "INNER JOIN (SELECT DISTINCT TRIM(CAST(cno AS VARCHAR)) AS cno_k, LOWER(TRIM(CAST(" + cnoCfg.catCol + " AS VARCHAR))) AS cat_k FROM v_cno_areas_pe WHERE LOWER(TRIM(CAST(" + cnoCfg.catCol + " AS VARCHAR))) IN ('obra nova', 'existente', 'reforma')) ar ON TRIM(CAST(c.cno AS VARCHAR)) = ar.cno_k"
				catExprUrb = "ar.cat_k"
			}
			qUrb := fmt.Sprintf(`
				SELECT
					COUNT(DISTINCT TRIM(CAST(c.cno AS VARCHAR))),
					COUNT(DISTINCT CASE WHEN %s = 'obra nova' THEN TRIM(CAST(c.cno AS VARCHAR)) END),
					COUNT(DISTINCT CASE WHEN %s = 'existente' THEN TRIM(CAST(c.cno AS VARCHAR)) END),
					COUNT(DISTINCT CASE WHEN %s = 'reforma' THEN TRIM(CAST(c.cno AS VARCHAR)) END)
				FROM v_cno_pe c
				INNER JOIN (
					SELECT DISTINCT TRIM(CAST(cno AS VARCHAR)) AS cno_k
					FROM v_cno_cnaes_pe
					WHERE %s LIKE '4213800%%'
				) cn ON TRIM(CAST(c.cno AS VARCHAR)) = cn.cno_k
				%s
				WHERE %s
			`, catExprUrb, catExprUrb, catExprUrb, cnaeNorm, areaJoinUrb, strings.Join(wUrb, " AND "))
			if err := DuckDB.QueryRow(qUrb, aUrb...).Scan(&urbTot, &urbNova, &urbExist, &urbRef); err != nil {
				log.Printf("⚠️ [Obras & Hab.] Erro CNO urbanização mun %s: %v", ibge6, err)
			}
		}

		resp["cno"] = []map[string]interface{}{
			{"segmento": "popular", "obras": ohSafeInt(pop), "area_m2_wins": ohSafeFloat(aPop)},
			{"segmento": "mercado_unifam", "obras": ohSafeInt(uni), "area_m2_wins": ohSafeFloat(aUni)},
			{"segmento": "mercado_multifam", "obras": ohSafeInt(multi), "area_m2_wins": ohSafeFloat(aMulti)},
			{"segmento": "urbanizacao_4213800", "obras": ohSafeInt(urbTot), "area_m2_wins": 0.0},
		}
		resp["cno_detalhe"] = gin.H{
			"popular": gin.H{
				"total": ohSafeInt(pop), "casa_popular": ohSafeInt(casaP), "conj_hab_popular": ohSafeInt(conjP),
				"obra_nova": ohSafeInt(pN), "existente": ohSafeInt(pE), "reforma": ohSafeInt(pR),
				"area_m2_wins": ohSafeFloat(aPop),
			},
			"mercado": gin.H{
				"total": ohSafeInt(uni) + ohSafeInt(multi), "unifamiliar": ohSafeInt(uni), "multifamiliar": ohSafeInt(multi),
				"obra_nova": ohSafeInt(mN), "existente": ohSafeInt(mE), "reforma": ohSafeInt(mR),
				"area_m2_wins": ohSafeFloat(aUni) + ohSafeFloat(aMulti),
			},
			"urbanizacao": gin.H{
				"total": ohSafeInt(urbTot),
				"obra_nova": ohSafeInt(urbNova), "existente": ohSafeInt(urbExist), "reforma": ohSafeInt(urbRef),
			},
		}
	} else if cnoCfg.fonte == "v_painel_obras_h3" {
		var pop, uni, multi sql.NullInt64
		qH3 := fmt.Sprintf(`
			SELECT
				COALESCE(SUM(TRY_CAST(cno_resid_pop AS BIGINT)), 0),
				COALESCE(SUM(TRY_CAST(cno_resid_unifam AS BIGINT)), 0),
				COALESCE(SUM(TRY_CAST(cno_resid_multifam AS BIGINT)), 0)
			FROM v_painel_obras_h3 WHERE %s = ?
		`, ohExprIBGE6("v_painel_obras_h3"))
		if err := DuckDB.QueryRow(qH3, ibge6).Scan(&pop, &uni, &multi); err != nil {
			log.Printf("⚠️ [Obras & Hab.] Erro CNO fallback H3 mun %s: %v", ibge6, err)
		}
		resp["cno"] = []map[string]interface{}{
			{"segmento": "popular", "obras": ohSafeInt(pop), "area_m2_wins": 0.0},
			{"segmento": "mercado_unifam", "obras": ohSafeInt(uni), "area_m2_wins": 0.0},
			{"segmento": "mercado_multifam", "obras": ohSafeInt(multi), "area_m2_wins": 0.0},
			{"segmento": "urbanizacao_4213800", "obras": int64(0), "area_m2_wins": 0.0},
		}
	}
	resp["cno_filtro_ano_ativo"] = cnoFiltroAnoAtivo

	// 6. ObrasGov (Infraestrutura federal — exc. habitação) + execucao/empenhos quando disponíveis
	if ohTemTabela("v_obrasgov_pe") {
		rx := ohRegexObrasGovHabAlias("v_obrasgov_pe", "o")
		sitCol := ohPrimeiraCol("v_obrasgov_pe", "situacao", "status")
		emExecExpr, conclExpr, paralExpr := "0", "0", "0"
		if sitCol != "" {
			sitExpr := fmt.Sprintf("LOWER(COALESCE(CAST(o.%s AS VARCHAR), ''))", sitCol)
			emExecExpr = fmt.Sprintf("SUM(CASE WHEN %s THEN 1 ELSE 0 END)", ohLikeAny(sitExpr, "execu", "andamento"))
			conclExpr = fmt.Sprintf("SUM(CASE WHEN %s THEN 1 ELSE 0 END)", ohLikeAny(sitExpr, "conclu", "entreg", "finaliz"))
			paralExpr = fmt.Sprintf("SUM(CASE WHEN %s THEN 1 ELSE 0 END)", ohLikeAny(sitExpr, "paralis", "suspens", "cancel"))
		}
		execJoin, execExpr := "", "NULL"
		if ohTemTabela("v_obrasgov_exec") && ohTemCol("v_obrasgov_exec", "id_projeto_investimento") && ohTemCol("v_obrasgov_pe", "id_projeto_investimento") {
			if pCol := ohPrimeiraCol("v_obrasgov_exec", "perc_execucao_fisica", "execucao_fisica", "percentual_execucao_fisica"); pCol != "" {
				execJoin = fmt.Sprintf("LEFT JOIN (SELECT TRIM(CAST(id_projeto_investimento AS VARCHAR)) AS pid, AVG(TRY_CAST(%s AS DOUBLE)) AS pct_fis FROM v_obrasgov_exec GROUP BY 1) ex ON TRIM(CAST(o.id_projeto_investimento AS VARCHAR)) = ex.pid", pCol)
				execExpr = "AVG(ex.pct_fis)"
			}
		}
		empJoin, pagoExpr := "", "0"
		if ohTemTabela("v_obrasgov_emp") && ohTemCol("v_obrasgov_emp", "id_projeto_investimento") && ohTemCol("v_obrasgov_pe", "id_projeto_investimento") {
			if pgCol := ohPrimeiraCol("v_obrasgov_emp", "valor_pago", "pago"); pgCol != "" {
				empJoin = fmt.Sprintf("LEFT JOIN (SELECT TRIM(CAST(id_projeto_investimento AS VARCHAR)) AS pid, SUM(TRY_CAST(%s AS DOUBLE)) AS v_pago FROM v_obrasgov_emp GROUP BY 1) em ON TRIM(CAST(o.id_projeto_investimento AS VARCHAR)) = em.pid", pgCol)
				pagoExpr = "COALESCE(SUM(em.v_pago), 0)"
			}
		}
		wOG := []string{ohExprIBGE6Alias("v_obrasgov_pe", "o") + " = ?", "NOT (" + rx + ")"}
		aOG := []interface{}{ibge6}
		if ogColAno := ohColAnoObrasGov(); ogColAno != "" {
			if anoOG := ohAnoExpr("v_obrasgov_pe", "o", ogColAno); anoOG != "" {
				if wA, aA := ohFiltroAno(anoOG, anoIni, anoFim); len(wA) > 0 {
					wOG = append(wOG, wA...)
					aOG = append(aOG, aA...)
				}
			}
		}
		var n, ex, cc, pr sql.NullInt64
		var vPrev, pctFis, vPago sql.NullFloat64
		valOGCol := ohColValorObrasGov()
		valOGExpr := "0"
		if valOGCol != "" {
			valOGExpr = fmt.Sprintf("COALESCE(SUM(%s), 0)", ohNumBR("o."+valOGCol))
		}
		q := fmt.Sprintf(`
			SELECT COUNT(*), %s, %s, %s,
				%s,
				%s, %s
			FROM v_obrasgov_pe o
			%s
			%s
			WHERE %s
		`, emExecExpr, conclExpr, paralExpr, valOGExpr, execExpr, pagoExpr, execJoin, empJoin, strings.Join(wOG, " AND "))
		if err := DuckDB.QueryRow(q, aOG...).Scan(&n, &ex, &cc, &pr, &vPrev, &pctFis, &vPago); err != nil {
			log.Printf("⚠️ [Obras & Hab.] Erro ObrasGov mun %s: %v", ibge6, err)
		}
		resp["obrasgov"] = gin.H{
			"total_infra":       ohSafeInt(n),
			"em_execucao":       ohSafeInt(ex),
			"concluidas":        ohSafeInt(cc),
			"paralisadas":       ohSafeInt(pr),
			"valor_previsto":    ohSafeFloat(vPrev),
			"valor_pago":        ohSafeFloat(vPago),
			"exec_fisica_media": ohSafeFloat(pctFis),
		}
	}

	// 7. Contexto territorial H3 do município
	if ohTemTabela("v_painel_obras_h3") {
		fcuExpr := "0"
		if ohTemCol("v_painel_obras_h3", "flag_fcu") {
			fcuExpr = "COALESCE(SUM(CASE WHEN " + ohBoolExpr("flag_fcu") + " THEN COALESCE(TRY_CAST(pop_ph AS DOUBLE),0) ELSE 0 END), 0)"
		}
		rurExpr := "0"
		if ohTemCol("v_painel_obras_h3", "flag_rural") {
			rurExpr = "COALESCE(SUM(CASE WHEN " + ohBoolExpr("flag_rural") + " THEN COALESCE(TRY_CAST(pop_ph AS DOUBLE),0) ELSE 0 END), 0)"
		}
		descExpr := "0"
		if ohTemCol("v_painel_obras_h3", "flag_descompasso_rd_q12") {
			descExpr = "COALESCE(SUM(CASE WHEN " + ohBoolExpr("flag_descompasso_rd_q12") + " THEN 1 ELSE 0 END), 0)"
		}
		escExpr, hospExpr, compExpr := "0", "0", "0"
		if ohTemCol("v_painel_obras_h3", "n_escolas") {
			escExpr = "COALESCE(SUM(TRY_CAST(n_escolas AS BIGINT)), 0)"
		}
		if ohTemCol("v_painel_obras_h3", "n_hospitais_sus") {
			hospExpr = "COALESCE(SUM(TRY_CAST(n_hospitais_sus AS BIGINT)), 0)"
		}
		if ohTemCol("v_painel_obras_h3", "n_sistemas_compesa") {
			compExpr = "COALESCE(SUM(TRY_CAST(n_sistemas_compesa AS BIGINT)), 0)"
		}
		var popTot, popFCU, popRur sql.NullFloat64
		var nDesc, nEsc, nHosp, nComp, nHex sql.NullInt64
		_ = DuckDB.QueryRow(fmt.Sprintf(`
			SELECT COUNT(*), COALESCE(SUM(TRY_CAST(pop_ph AS DOUBLE)), 0), %s, %s, %s, %s, %s, %s
			FROM v_painel_obras_h3 WHERE %s = ?
		`, fcuExpr, rurExpr, descExpr, escExpr, hospExpr, compExpr, ohExprIBGE6("v_painel_obras_h3")), ibge6).
			Scan(&nHex, &popTot, &popFCU, &popRur, &nDesc, &nEsc, &nHosp, &nComp)
		pt := ohSafeFloat(popTot)
		pctFCU, pctRur := 0.0, 0.0
		if pt > 0 {
			pctFCU = math.Round((ohSafeFloat(popFCU)/pt)*1000) / 10
			pctRur = math.Round((ohSafeFloat(popRur)/pt)*1000) / 10
		}
		resp["contexto_h3"] = gin.H{
			"n_hexagonos":          ohSafeInt(nHex),
			"pop_total_h3":         pt,
			"pct_pop_fcu":          pctFCU,
			"pct_pop_rural":        pctRur,
			"n_hex_descompasso_rd": ohSafeInt(nDesc),
			"n_escolas":            ohSafeInt(nEsc),
			"n_hospitais_sus":      ohSafeInt(nHosp),
			"n_sistemas_compesa":   ohSafeInt(nComp),
		}
	}

	// 8. Qualidade habitacional municipal (Censo 2022)
	if ohTemTabela("v_censo_qualidade_hab_mun") {
		rows, err := ohQueryMaps(fmt.Sprintf(`SELECT * FROM v_censo_qualidade_hab_mun WHERE %s = ? LIMIT 1`,
			ohExprIBGE6("v_censo_qualidade_hab_mun")), ibge6)
		if err != nil {
			log.Printf("⚠️ [Obras & Hab.] Erro Censo 2022 qualidade hab mun %s: %v", ibge6, err)
		} else if len(rows) > 0 {
			resp["censo_qualidade_hab"] = rows[0]
		}
	}

	c.JSON(http.StatusOK, resp)
}
