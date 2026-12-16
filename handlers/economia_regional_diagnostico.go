package handlers

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

// =========================================================================
// CAMADA DE TEXTO DIAGNÓSTICO DINÂMICO (PERFIS ESTRUTURAIS + TEMPLATES)
// =========================================================================

type perfilPoloREGIC struct {
	MunicipioOuAP   string  `json:"municipio_ou_ap"`
	Hierarquia      string  `json:"hierarquia"`
	CGT             float64 `json:"cgt"`
	IA              float64 `json:"ia"`
	SemHinterlandia bool    `json:"sem_hinterlandia"`
}

type perfilPolarizacaoExt struct {
	Destino    string  `json:"destino"`
	UF         string  `json:"uf"`
	NFluxos    int     `json:"n_fluxos"`
	MaxPctPeso float64 `json:"max_pct_peso"`
}

type perfilAtivoFicha struct {
	Ativo string `json:"ativo"`
	Eixo  string `json:"eixo"`
	Fonte string `json:"fonte"`
	Ano   string `json:"ano"`
}

type perfilRDEstrutural struct {
	CodRD      string `json:"cod_rd"`
	Macrorreg  string `json:"macrorregiao"`
	Territorio struct {
		NMun    int     `json:"n_mun"`
		AreaKm2 float64 `json:"area_km2"`
	} `json:"territorio"`
	Regic2018 struct {
		Polos               []perfilPoloREGIC      `json:"polos"`
		PolarizacoesExt     []perfilPolarizacaoExt `json:"polarizacoes_externas"`
		SinteseFuncional    string                 `json:"sintese_funcional"`
	} `json:"regic_2018"`
	AtivosFichas []perfilAtivoFicha `json:"ativos_estruturais_fichas"`
	Vetores      struct {
		TransicaoEnergetica    bool   `json:"transicao_energetica"`
		NotaEmpregosRenovaveis bool   `json:"nota_empregos_renovaveis"`
		BioeconomiaClima       string `json:"bioeconomia_clima"`
		Logistica              string `json:"logistica"`
		FiscalReforma          string `json:"fiscal_reforma"`
	} `json:"vetores_futuro_aderentes"`
}

type perfisEstruturaisFile struct {
	Versao string                          `json:"versao"`
	RDs    map[string]perfilRDEstrutural `json:"rds"`
}

type templatesDiagnosticoFile struct {
	Versao  string `json:"versao"`
	Limiares struct {
		HHIBaixaMax              float64 `json:"hhi_baixa_max"`
		HHIAltaMin               float64 `json:"hhi_alta_min"`
		HHIDeltaEstavel          float64 `json:"hhi_delta_estavel"`
		QLMatrizMin              float64 `json:"ql_matriz_min"`
		QLMatrizNSetores         int     `json:"ql_matriz_n_setores"`
		ShiftShareCompAmplifica  float64 `json:"shift_share_comp_amplifica_pct"`
		TerciarizacaoRatioPE     float64 `json:"terciarizacao_ratio_pe"`
		TerciarizacaoShareGanho  float64 `json:"terciarizacao_share_ganho_min"`
	} `json:"limiares"`
	Blocos struct {
		BlocoA map[string]string `json:"bloco_a"`
		BlocoB map[string]string `json:"bloco_b"`
	} `json:"blocos"`
	RegrasCondicionais []struct {
		ID            string `json:"id"`
		Condicao      string `json:"condicao"`
		Bloco         string `json:"bloco"`
		Classificacao string `json:"classificacao"`
	} `json:"regras_condicionais"`
	AlertasMetodologicos map[string]string `json:"alertas_metodologicos"`
	NotaRenovaveisPadrao string            `json:"nota_renovaveis_padrao"`
}

var (
	diagJSONOnce sync.Once
	diagPerfis   *perfisEstruturaisFile
	diagTemplates *templatesDiagnosticoFile
	rePlaceholder = regexp.MustCompile(`\{\{([^}]+)\}\}`)
)

func resolveEcoJSONPath(filename string) (string, bool) {
	if dir := strings.TrimSpace(os.Getenv("AURORA_DATA_DIR")); dir != "" {
		cand := filepath.Join(dir, "json", filename)
		if _, err := os.Stat(cand); err == nil {
			return filepath.ToSlash(cand), true
		}
	}
	for _, base := range []string{"data/json", "../data/json", "C:/dados/aurora/json"} {
		cand := filepath.Join(base, filename)
		if _, err := os.Stat(cand); err == nil {
			return filepath.ToSlash(cand), true
		}
	}
	return filepath.ToSlash(filepath.Join("data/json", filename)), false
}

func carregarJSONsDiagnostico() {
	diagJSONOnce.Do(func() {
		if pPath, ok := resolveEcoJSONPath("perfis_estruturais_12_rds.json"); ok {
			if raw, err := os.ReadFile(pPath); err == nil {
				var pf perfisEstruturaisFile
				if err := json.Unmarshal(raw, &pf); err == nil {
					diagPerfis = &pf
					log.Printf("✅ [Economia Regional] Perfis estruturais carregados (%d RDs) de %s.", len(pf.RDs), pPath)
				} else {
					log.Printf("⚠️ [Economia Regional] Erro ao decodificar %s: %v", pPath, err)
				}
			}
		} else {
			log.Printf("⚠️ [Economia Regional] JSON não encontrado: %s", pPath)
		}

		if tPath, ok := resolveEcoJSONPath("templates_diagnostico_dinamico.json"); ok {
			if raw, err := os.ReadFile(tPath); err == nil {
				var tf templatesDiagnosticoFile
				if err := json.Unmarshal(raw, &tf); err == nil {
					diagTemplates = &tf
					log.Printf("✅ [Economia Regional] Templates de diagnóstico carregados (v%s) de %s.", tf.Versao, tPath)
				} else {
					log.Printf("⚠️ [Economia Regional] Erro ao decodificar %s: %v", tPath, err)
				}
			}
		} else {
			log.Printf("⚠️ [Economia Regional] JSON não encontrado: %s", tPath)
		}
	})
}

// Formatação pt-BR segura contra NULL/NaN/Inf
func ptBRIntStr(n int64) string {
	neg := n < 0
	if neg {
		n = -n
	}
	s := strconv.FormatInt(n, 10)
	var b strings.Builder
	for i, ch := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(ch)
	}
	if neg {
		return "-" + b.String()
	}
	return b.String()
}

func fmtIntBR(v float64, ok bool) string {
	if !ok || math.IsNaN(v) || math.IsInf(v, 0) {
		return "n.d."
	}
	return ptBRIntStr(int64(math.Round(v)))
}

func fmtNullIntBR(nf sql.NullFloat64) string {
	return fmtIntBR(nf.Float64, nf.Valid)
}

func fmtNullInt64BR(ni sql.NullInt64) string {
	if !ni.Valid {
		return "n.d."
	}
	return ptBRIntStr(ni.Int64)
}

func fmtDecBR(v float64, ok bool, dec int) string {
	if !ok || math.IsNaN(v) || math.IsInf(v, 0) {
		return "n.d."
	}
	neg := v < 0
	if neg {
		v = -v
	}
	pow := math.Pow(10, float64(dec))
	rounded := math.Round(v*pow) / pow
	intPart := int64(math.Floor(rounded))
	fracVal := int64(math.Round((rounded - float64(intPart)) * pow))
	if fracVal >= int64(pow) {
		intPart++
		fracVal = 0
	}
	intStr := ptBRIntStr(intPart)
	if dec <= 0 {
		if neg && intPart > 0 {
			return "-" + intStr
		}
		return intStr
	}
	fracStr := fmt.Sprintf("%0*d", dec, fracVal)
	res := intStr + "," + fracStr
	if neg && (intPart > 0 || fracVal > 0) {
		return "-" + res
	}
	return res
}

func fmtNullDecBR(nf sql.NullFloat64, dec int) string {
	return fmtDecBR(nf.Float64, nf.Valid, dec)
}

func fmtNullDivDecBR(nf sql.NullFloat64, divisor float64, dec int) string {
	if !nf.Valid || math.IsNaN(nf.Float64) || math.IsInf(nf.Float64, 0) || divisor == 0 {
		return "n.d."
	}
	return fmtDecBR(nf.Float64/divisor, true, dec)
}

func fmtSignedIntBR(v float64) string {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return "n.d."
	}
	r := int64(math.Round(v))
	if r > 0 {
		return "+" + ptBRIntStr(r)
	}
	return ptBRIntStr(r)
}

func fmtSignedDecBR(v float64, dec int) string {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return "n.d."
	}
	s := fmtDecBR(v, true, dec)
	if v > 0 && !strings.HasPrefix(s, "-") {
		return "+" + s
	}
	return s
}

func fmtNullSignedIntBR(nf sql.NullFloat64) string {
	if !nf.Valid || math.IsNaN(nf.Float64) || math.IsInf(nf.Float64, 0) {
		return "n.d."
	}
	return fmtSignedIntBR(nf.Float64)
}

func fmtNullStr(ns sql.NullString) string {
	if !ns.Valid || strings.TrimSpace(ns.String) == "" || strings.EqualFold(strings.TrimSpace(ns.String), "NA") {
		return "n.d."
	}
	return strings.TrimSpace(ns.String)
}

func fmtAnoMesYYYYMM(raw string) string {
	s := strings.TrimSpace(raw)
	if len(s) == 6 {
		if _, err := strconv.Atoi(s); err == nil {
			return s[4:6] + "/" + s[0:4]
		}
	}
	if s == "" || s == "n.d." {
		return "n.d."
	}
	return s
}

func interpolarTemplate(tpl string, vars map[string]string) string {
	res := rePlaceholder.ReplaceAllStringFunc(tpl, func(match string) string {
		key := strings.TrimSpace(match[2 : len(match)-2])
		if val, ok := vars[key]; ok {
			return val
		}
		return "n.d."
	})
	return strings.TrimSpace(res)
}

func classificarRegraHHI(hhiNorm float64, tpl *templatesDiagnosticoFile) string {
	baixaMax := 0.12
	altaMin := 0.19
	if tpl != nil {
		if tpl.Limiares.HHIBaixaMax > 0 {
			baixaMax = tpl.Limiares.HHIBaixaMax
		}
		if tpl.Limiares.HHIAltaMin > 0 {
			altaMin = tpl.Limiares.HHIAltaMin
		}
	}
	idAlvo := "hhi_moderada"
	if hhiNorm < baixaMax {
		idAlvo = "hhi_baixa"
	} else if hhiNorm >= altaMin {
		idAlvo = "hhi_alta"
	}
	if tpl != nil {
		for _, r := range tpl.RegrasCondicionais {
			if r.ID == idAlvo && r.Classificacao != "" {
				return r.Classificacao
			}
		}
	}
	switch idAlvo {
	case "hhi_baixa":
		return "baixa concentração setorial (estrutura diversificada)"
	case "hhi_alta":
		return "alta concentração setorial (estrutura monoprodutora/dependente)"
	default:
		return "concentração setorial moderada"
	}
}

func classificarRegraShiftShare(deltaTotal, efEst, efEstr, efComp float64, tpl *templatesDiagnosticoFile) string {
	pctAmpl := 0.25
	if tpl != nil && tpl.Limiares.ShiftShareCompAmplifica > 0 {
		pctAmpl = tpl.Limiares.ShiftShareCompAmplifica
	}
	idAlvo := "ss_retracao_geral"
	if deltaTotal > 0 {
		if efEst > 0 && efComp >= pctAmpl*deltaTotal {
			idAlvo = "ss_amplificado"
		} else if efEst > 0 && efComp >= 0 && efComp < pctAmpl*deltaTotal && efEstr < efEst {
			idAlvo = "ss_marginal"
		} else if efComp > efEst && efComp > 0 {
			idAlvo = "ss_comp_puro"
		} else if efEst > 0 && efComp < 0 {
			idAlvo = "ss_mare_perda"
		} else if efEstr > 0 && efEstr >= math.Max(efEst, efComp) {
			idAlvo = "ss_mix"
		} else {
			idAlvo = "ss_marginal"
		}
	} else {
		if efComp < 0 && math.Abs(efComp) >= math.Abs(efEstr) {
			idAlvo = "ss_retracao_comp"
		} else {
			idAlvo = "ss_retracao_geral"
		}
	}
	if tpl != nil {
		for _, r := range tpl.RegrasCondicionais {
			if r.ID == idAlvo && r.Classificacao != "" {
				return r.Classificacao
			}
		}
	}
	return "Desempenho misto no período."
}

func montarOrientacoesDiagnosticoRD(
	db *sql.DB,
	rd string,
	ano int,
	ref string,
	janela string,
	anoIni int,
	anoFim int,
	massaCritica bool,
	vinculosAtivos float64,
	massaSalarialReal float64,
	nSetores int,
	hhiNorm float64,
	rankHHI int,
	qlRows []gin.H,
	hhiSerie []gin.H,
	ssRows []gin.H,
	totValIni float64,
	totValFim float64,
	totDelta float64,
	totEfEst float64,
	totEfEstr float64,
	totEfComp float64,
	nNovos int,
	nExtintos int,
) gin.H {
	carregarJSONsDiagnostico()
	if diagPerfis == nil || diagTemplates == nil || db == nil {
		return nil
	}

	perfil, hasPerfil := diagPerfis.RDs[rd]
	if !hasPerfil {
		return nil
	}

	// 1. Consulta indicadores complementares da RD no ano (com fallback seguro para NULL/NaN)
	var (
		nMun, capagAB, capagC, capagND, qtdEtes, vagasTec, nMunFisc, empAtivas, empSaldo12m sql.NullInt64
		areaKm2, pop2026, popRD, mvi, txMvi, estabAltaTec, salAvgSup, taxaMeizacao          sql.NullFloat64
		caged2025, caged2026, pib1000_2023, pibpc2023, vabAgro, vabInd, vabServ, vabAdm      sql.NullFloat64
		pibpcPopRef                                                                          sql.NullInt64
		expTotal, impTotal, ideb5, ideb9, idebEM, cob4g5g, cobFibra, densScm, ibcAnatel      sql.NullFloat64
		rodoviasKm, percUrb, indEnvelh, rdJovem, rdIdosa, pctPia                             sql.NullFloat64
		cadTotal, cadPobreza, cadBaixa, bfFam, bfPrimInf                                     sql.NullFloat64
		siconfiRcl, siconfiImpPct, siconfiInvPct, siconfiPesPct, cotaIcms                    sql.NullFloat64
		pnadcDesoc, pnadcSubutil, pnadcPart                                                  sql.NullFloat64
		cadAnoMes, bfAnoMes, pnadcTrim                                                       sql.NullString
	)

	_ = db.QueryRow(`
		SELECT
			n_mun, area_km2, pop_2026_demog, pop_rd, mvi, tx_mvi_razao,
			estab_alta_tec, sal_avg_sup, empresas_ativas_2026, taxa_meizacao_2026, empresas_saldo_12m_2026,
			caged_saldo_2025, caged_saldo_2026_9m, pib_1000_2023, pibpc_2023, pibpc_2023_pop_ref,
			vab_agro_pct_2021, vab_ind_pct_2021, vab_serv_pct_2021, vab_adm_pct_2021,
			exp_total, imp_total, qtd_etes_total, vagas_tec_integrado_ano,
			ideb_5ano, ideb_9ano, ideb_em_2023, cob_pop_4g5g, cob_fibra, dens_scm, ibc_anatel,
			rodovias_ext_km, perc_pop_urb_2022, ind_envelhecimento, rd_jovem, rd_idosa, pct_pia,
			cadunico_ano_mes, cadunico_fam_total, cadunico_fam_pobreza, cadunico_fam_baixa_renda,
			bf_ano_mes, bf_familias, bf_primeira_infancia,
			pnadc_uf_trimestre, pnadc_uf_desocupacao, pnadc_uf_subutilizacao, pnadc_uf_participacao,
			capag_a_b_n, capag_c_n, capag_nd_n, n_mun_fisc,
			siconfi_rcl, siconfi_impostos_rcl_pct, siconfi_invest_rcl_pct, siconfi_pessoal_rcl_pct, cota_icms
		FROM v_eco_complementares_rd
		WHERE rd = ? AND ano = ?
	`, rd, ano).Scan(
		&nMun, &areaKm2, &pop2026, &popRD, &mvi, &txMvi,
		&estabAltaTec, &salAvgSup, &empAtivas, &taxaMeizacao, &empSaldo12m,
		&caged2025, &caged2026, &pib1000_2023, &pibpc2023, &pibpcPopRef,
		&vabAgro, &vabInd, &vabServ, &vabAdm,
		&expTotal, &impTotal, &qtdEtes, &vagasTec,
		&ideb5, &ideb9, &idebEM, &cob4g5g, &cobFibra, &densScm, &ibcAnatel,
		&rodoviasKm, &percUrb, &indEnvelh, &rdJovem, &rdIdosa, &pctPia,
		&cadAnoMes, &cadTotal, &cadPobreza, &cadBaixa,
		&bfAnoMes, &bfFam, &bfPrimInf,
		&pnadcTrim, &pnadcDesoc, &pnadcSubutil, &pnadcPart,
		&capagAB, &capagC, &capagND, &nMunFisc,
		&siconfiRcl, &siconfiImpPct, &siconfiInvPct, &siconfiPesPct, &cotaIcms,
	)

	// População de referência e densidade
	popRefVal := pop2026
	popAnoStr := "2026 est."
	if popRD.Valid && !math.IsNaN(popRD.Float64) && popRD.Float64 > 0 {
		popRefVal = popRD
		popAnoStr = strconv.Itoa(ano)
	}
	densStr := "n.d."
	if popRefVal.Valid && !math.IsNaN(popRefVal.Float64) && areaKm2.Valid && !math.IsNaN(areaKm2.Float64) && areaKm2.Float64 > 0 {
		densStr = fmtDecBR(popRefVal.Float64/areaKm2.Float64, true, 1)
	}

	// 2. Totais de PE no ano (participação de vínculos e rendimento médio real de PE)
	var peVinculos, peMassaReal float64
	if rows, err := db.Query(`
		SELECT variavel, SUM(valor)
		FROM v_eco_base_rd_setor
		WHERE ano = ? AND variavel IN ('vinculos_ativos', 'massa_salarial_real')
		GROUP BY variavel
	`, ano); err == nil {
		for rows.Next() {
			var vr string
			var tot float64
			if rows.Scan(&vr, &tot) == nil {
				if vr == "vinculos_ativos" {
					peVinculos = tot
				} else if vr == "massa_salarial_real" {
					peMassaReal = tot
				}
			}
		}
		rows.Close()
	}

	partVinculosPE := 0.0
	if peVinculos > 0 {
		partVinculosPE = (vinculosAtivos / peVinculos) * 100.0
	}
	rendMedioRD := 0.0
	if vinculosAtivos > 0 {
		rendMedioRD = massaSalarialReal / vinculosAtivos
	}
	rendMedioPE := 0.0
	if peVinculos > 0 {
		rendMedioPE = peMassaReal / peVinculos
	}
	diffRendStr := "em linha"
	if rendMedioPE > 0 && rendMedioRD > 0 {
		diffPct := ((rendMedioRD / rendMedioPE) - 1.0) * 100.0
		if diffPct >= 1.0 {
			diffRendStr = fmtDecBR(diffPct, true, 1) + "% acima"
		} else if diffPct <= -1.0 {
			diffRendStr = fmtDecBR(math.Abs(diffPct), true, 1) + "% abaixo"
		}
	}

	// 3. Listas QL (top 5 com massa crítica + emergentes sem massa crítica)
	topQLParts := make([]string, 0, 5)
	for _, r := range qlRows {
		if len(topQLParts) >= 5 {
			break
		}
		qlVal, _ := r["ql"].(float64)
		if qlVal <= 1.0 {
			continue
		}
		setorCod := fmt.Sprintf("%v", r["setor"])
		nmSetor := fmt.Sprintf("%v", r["nm_setor"])
		vinc, _ := r["valor"].(float64)
		topQLParts = append(topQLParts, fmt.Sprintf("%s (%s; QL %s; %s vínc.)", nmSetor, setorCod, fmtDecBR(qlVal, true, 2), fmtIntBR(vinc, true)))
	}
	topQLLista := "nenhum setor com QL > 1 neste filtro"
	if len(topQLParts) > 0 {
		topQLLista = strings.Join(topQLParts, "; ")
	}

	emergentesParts := make([]string, 0, 5)
	if rows, err := db.Query(`
		SELECT setor, nm_setor, valor, ql
		FROM v_eco_ql_rd
		WHERE rd = ? AND ano = ? AND referencia = ? AND flag_massa_critica = FALSE AND ql > 1.0
		ORDER BY ql DESC
		LIMIT 5
	`, rd, ano, ref); err == nil {
		for rows.Next() {
			var s, nm string
			var val, ql float64
			if rows.Scan(&s, &nm, &val, &ql) == nil {
				emergentesParts = append(emergentesParts, fmt.Sprintf("%s (%s; QL %s; %s vínc.)", nm, s, fmtDecBR(ql, true, 2), fmtIntBR(val, true)))
			}
		}
		rows.Close()
	}
	emergentesLista := "nenhum nicho emergente com QL > 1"
	if len(emergentesParts) > 0 {
		emergentesLista = strings.Join(emergentesParts, "; ")
	}

	// 4. HHI trajetória desde 2015 e matriz QL x HHI
	var hhi2015 float64
	has2015 := false
	for _, p := range hhiSerie {
		if a, _ := p["ano"].(int); a == 2015 {
			hhi2015, _ = p["hhi_norm"].(float64)
			has2015 = true
			break
		}
	}
	deltaHHI := 0.0
	if has2015 {
		deltaHHI = hhiNorm - hhi2015
	}
	limEstavel := diagTemplates.Limiares.HHIDeltaEstavel
	if limEstavel <= 0 {
		limEstavel = 0.015
	}
	hhiTraj := "estável"
	if deltaHHI <= -limEstavel {
		hhiTraj = "em diversificação"
	} else if deltaHHI >= limEstavel {
		hhiTraj = "em concentração"
	}

	// Rank invertido para "mais diversificada" (1ª = menor HHI)
	rankDiversificada := 1
	if rankHHI > 0 {
		// rankHHI veio ordenado DESC (mais concentrada = 1); inverter sobre 12
		rankDiversificada = 13 - rankHHI
		if rankDiversificada < 1 {
			rankDiversificada = 1
		}
	}

	qlMin := diagTemplates.Limiares.QLMatrizMin
	if qlMin <= 0 {
		qlMin = 1.5
	}
	nSetMin := diagTemplates.Limiares.QLMatrizNSetores
	if nSetMin <= 0 {
		nSetMin = 5
	}
	cntQLForte := 0
	for _, r := range qlRows {
		if q, _ := r["ql"].(float64); q >= qlMin {
			if mc, _ := r["flag_massa_critica"].(bool); mc {
				cntQLForte++
			}
		}
	}
	qlHhiMatriz := "Diversificação moderada com especializações pontuais"
	if hhiNorm < 0.12 && cntQLForte >= nSetMin {
		qlHhiMatriz = "Hub diversificado com múltiplas especializações consolidadas"
	} else if hhiNorm >= 0.19 && cntQLForte >= 1 {
		qlHhiMatriz = "Estrutura concentrada ancorada em poucos polos especializados"
	} else if hhiNorm >= 0.19 {
		qlHhiMatriz = "Alta concentração produtiva com baixa densidade de polos alternativos"
	}

	// 5. Shift-Share listas (top ganhos/perdas competitivos + novos/extintos)
	pctCrescSS := 0.0
	if totValIni > 0 {
		pctCrescSS = (totDelta / totValIni) * 100.0
	}
	ssSortedComp := append([]gin.H(nil), ssRows...)
	sort.Slice(ssSortedComp, func(i, j int) bool {
		ci, _ := ssSortedComp[i]["ef_competitivo"].(float64)
		cj, _ := ssSortedComp[j]["ef_competitivo"].(float64)
		return ci > cj
	})
	ganhoParts := make([]string, 0, 3)
	for _, r := range ssSortedComp {
		if len(ganhoParts) >= 3 {
			break
		}
		if ec, _ := r["ef_competitivo"].(float64); ec > 0 {
			ganhoParts = append(ganhoParts, fmt.Sprintf("%v (%s)", r["nm_setor"], fmtSignedIntBR(ec)))
		}
	}
	perdaParts := make([]string, 0, 3)
	for i := len(ssSortedComp) - 1; i >= 0 && len(perdaParts) < 3; i-- {
		r := ssSortedComp[i]
		if ec, _ := r["ef_competitivo"].(float64); ec < 0 {
			perdaParts = append(perdaParts, fmt.Sprintf("%v (%s)", r["nm_setor"], fmtSignedIntBR(ec)))
		}
	}
	ganhoLista := "sem ganhos competitivos líquidos"
	if len(ganhoParts) > 0 {
		ganhoLista = strings.Join(ganhoParts, "; ")
	}
	perdaLista := "sem perdas competitivas líquidas"
	if len(perdaParts) > 0 {
		perdaLista = strings.Join(perdaParts, "; ")
	}

	novosParts := make([]string, 0, 5)
	extintosParts := make([]string, 0, 5)
	for _, r := range ssRows {
		if fn, _ := r["flag_novo_setor"].(bool); fn && len(novosParts) < 5 {
			novosParts = append(novosParts, fmt.Sprintf("%v (%s)", r["nm_setor"], fmtIntBR(r["val_fim"].(float64), true)))
		}
		if fe, _ := r["flag_setor_extinto"].(bool); fe && len(extintosParts) < 5 {
			extintosParts = append(extintosParts, fmt.Sprintf("%v", r["nm_setor"]))
		}
	}
	novosLista := "nenhum"
	if len(novosParts) > 0 {
		novosLista = strings.Join(novosParts, "; ")
	}
	extintosLista := "nenhum"
	if len(extintosParts) > 0 {
		extintosLista = strings.Join(extintosParts, "; ")
	}

	// 6. Regra condicional de terciarização improdutiva (setores privados 45–97 exceto 84)
	alertaTerc := ""
	if rendMedioPE > 0 {
		ratioPE := diagTemplates.Limiares.TerciarizacaoRatioPE
		if ratioPE <= 0 {
			ratioPE = 0.70
		}
		shareMin := diagTemplates.Limiares.TerciarizacaoShareGanho
		if shareMin <= 0 {
			shareMin = 0.50
		}
		var ganhoPriv, ganhoServBaixo float64
		_ = db.QueryRow(`
			WITH rend_setor AS (
				SELECT setor,
				       SUM(CASE WHEN variavel = 'massa_salarial_real' THEN valor ELSE 0 END) /
				       NULLIF(SUM(CASE WHEN variavel = 'vinculos_ativos' THEN valor ELSE 0 END), 0) AS rend_med
				FROM v_eco_base_rd_setor
				WHERE rd = ? AND ano = ?
				GROUP BY setor
			)
			SELECT
				COALESCE(SUM(CASE WHEN s.setor != '84' AND s.delta_total > 0 THEN s.delta_total ELSE 0 END), 0),
				COALESCE(SUM(CASE WHEN TRY_CAST(s.setor AS INTEGER) BETWEEN 45 AND 97 AND s.setor != '84' AND s.delta_total > 0 AND r.rend_med < ? THEN s.delta_total ELSE 0 END), 0)
			FROM v_eco_shift_share_rd s
			LEFT JOIN rend_setor r ON s.setor = r.setor
			WHERE s.rd = ? AND s.janela = ? AND s.ano_fim = ? AND s.referencia = ?
		`, rd, ano, ratioPE*rendMedioPE, rd, janela, anoFim, ref).Scan(&ganhoPriv, &ganhoServBaixo)
		if ganhoPriv > 0 && (ganhoServBaixo/ganhoPriv) >= shareMin {
			for _, rc := range diagTemplates.RegrasCondicionais {
				if rc.ID == "terciarizacao_improdutiva" {
					alertaTerc = rc.Classificacao
					break
				}
			}
		}
	}

	// 7. Monta conexões externas e ativos do perfil estrutural
	conexParts := make([]string, 0, len(perfil.Regic2018.PolarizacoesExt))
	for _, px := range perfil.Regic2018.PolarizacoesExt {
		conexParts = append(conexParts, fmt.Sprintf("%s (%s fluxos)", px.Destino, ptBRIntStr(int64(px.NFluxos))))
	}
	conexStr := "sem conexões externas mapeadas"
	if len(conexParts) > 0 {
		conexStr = strings.Join(conexParts, "; ")
	}

	ativosParts := make([]string, 0, len(perfil.AtivosFichas))
	for _, at := range perfil.AtivosFichas {
		ativosParts = append(ativosParts, at.Ativo)
	}
	ativosStr := "ativos em levantamento"
	if len(ativosParts) > 0 {
		ativosStr = strings.Join(ativosParts, "; ")
	}

	notaRenov := ""
	if perfil.Vetores.NotaEmpregosRenovaveis {
		notaRenov = diagTemplates.NotaRenovaveisPadrao
	}

	filtroMCTxt := "apenas setores com massa crítica"
	if !massaCritica {
		filtroMCTxt = "todos os setores, sem filtro de massa crítica"
	}

	anoFiscRef := strconv.Itoa(ano)
	if !siconfiRcl.Valid || math.IsNaN(siconfiRcl.Float64) {
		anoFiscRef = fmt.Sprintf("%d (n.d.)", ano)
	}
	anoRecRef := strconv.Itoa(ano)
	if !cotaIcms.Valid || math.IsNaN(cotaIcms.Float64) {
		anoRecRef = fmt.Sprintf("%d (n.d.)", ano)
	}

	nMunVal := perfil.Territorio.NMun
	if nMun.Valid && nMun.Int64 > 0 {
		nMunVal = int(nMun.Int64)
	}

	// 8. Dicionário completo de placeholders
	vars := map[string]string{
		"rd":                       rd,
		"ano":                      strconv.Itoa(ano),
		"referencia":               ref,
		"janela":                   janela,
		"ano_ini":                  strconv.Itoa(anoIni),
		"ano_fim":                  strconv.Itoa(anoFim),
		"n_mun":                    ptBRIntStr(int64(nMunVal)),
		"pop_ref":                  fmtNullIntBR(popRefVal),
		"pop_ano_ref":              popAnoStr,
		"densidade_hab_km2":        densStr,
		"regic_sintese_funcional":  perfil.Regic2018.SinteseFuncional,
		"regic_conexoes_externas":  conexStr,
		"vinculos_ativos":          fmtIntBR(vinculosAtivos, true),
		"part_vinculos_pe":         fmtDecBR(partVinculosPE, true, 1),
		"massa_salarial_real_mi":   fmtDecBR(massaSalarialReal/1e6, true, 1),
		"rend_medio_real":          fmtDecBR(rendMedioRD, rendMedioRD > 0, 2),
		"pe_rend_medio_real":       fmtDecBR(rendMedioPE, rendMedioPE > 0, 2),
		"diff_rend_pe_txt":         diffRendStr,
		"filtro_massa_critica_txt": filtroMCTxt,
		"top_ql_lista":             topQLLista,
		"estab_alta_tec":           fmtNullIntBR(estabAltaTec),
		"sal_avg_sup":              fmtNullDecBR(salAvgSup, 2),
		"empresas_ativas_2026":     fmtNullInt64BR(empAtivas),
		"taxa_meizacao_2026":       fmtNullDecBR(taxaMeizacao, 1),
		"empresas_saldo_12m_2026":  fmtNullInt64BR(empSaldo12m),
		"caged_saldo_2025":         fmtNullSignedIntBR(caged2025),
		"caged_saldo_2026_9m":      fmtNullSignedIntBR(caged2026),
		"pib_2023_bi":              fmtNullDivDecBR(pib1000_2023, 1e6, 2),
		"pibpc_2023":               fmtNullDecBR(pibpc2023, 2),
		"pibpc_2023_pop_ref":       fmtNullInt64BR(pibpcPopRef),
		"vab_serv_pct_2021":        fmtNullDecBR(vabServ, 1),
		"vab_adm_pct_2021":         fmtNullDecBR(vabAdm, 1),
		"vab_ind_pct_2021":         fmtNullDecBR(vabInd, 1),
		"vab_agro_pct_2021":        fmtNullDecBR(vabAgro, 1),
		"exp_total_mi":             fmtNullDivDecBR(expTotal, 1e6, 1),
		"imp_total_mi":             fmtNullDivDecBR(impTotal, 1e6, 1),
		"qtd_etes_total":           fmtNullInt64BR(qtdEtes),
		"vagas_tec_integrado_ano":  fmtNullInt64BR(vagasTec),
		"ideb_5ano":                fmtNullDecBR(ideb5, 1),
		"ideb_9ano":                fmtNullDecBR(ideb9, 1),
		"ideb_em_2023":             fmtNullDecBR(idebEM, 1),
		"cob_pop_4g5g":             fmtNullDecBR(cob4g5g, 1),
		"cob_fibra":                fmtNullDecBR(cobFibra, 1),
		"dens_scm":                 fmtNullDecBR(densScm, 1),
		"ibc_anatel":               fmtNullDecBR(ibcAnatel, 1),
		"rodovias_ext_km":          fmtNullDecBR(rodoviasKm, 1),
		"ativos_fichas_lista":      ativosStr,
		"vetor_logistica":          perfil.Vetores.Logistica,
		"lacunas_v1_a3":            diagTemplates.AlertasMetodologicos["lacunas_v1"],
		"delta_total_signed":       fmtSignedIntBR(totDelta),
		"pct_cresc_ss":             fmtSignedDecBR(pctCrescSS, 1),
		"val_ini_ss":               fmtIntBR(totValIni, true),
		"val_fim_ss":               fmtIntBR(totValFim, true),
		"shift_share_motor_txt":    classificarRegraShiftShare(totDelta, totEfEst, totEfEstr, totEfComp, diagTemplates),
		"ef_estadual_signed":       fmtSignedIntBR(totEfEst),
		"ef_estrutural_signed":     fmtSignedIntBR(totEfEstr),
		"ef_competitivo_signed":    fmtSignedIntBR(totEfComp),
		"top_ganho_comp_lista":     ganhoLista,
		"top_perda_comp_lista":     perdaLista,
		"hhi_norm":                 fmtDecBR(hhiNorm, true, 4),
		"n_setores":                ptBRIntStr(int64(nSetores)),
		"hhi_class_txt":            classificarRegraHHI(hhiNorm, diagTemplates),
		"rank_hhi_pe":              ptBRIntStr(int64(rankDiversificada)),
		"hhi_trajetoria_txt":       hhiTraj,
		"delta_hhi_norm_signed":    fmtSignedDecBR(deltaHHI, 4),
		"ql_hhi_matriz_txt":        qlHhiMatriz,
		"alerta_terciarizacao_txt": alertaTerc,
		"perc_pop_urb_2022":        fmtNullDecBR(percUrb, 1),
		"ind_envelhecimento":       fmtNullDecBR(indEnvelh, 1),
		"rd_jovem":                 fmtNullDecBR(rdJovem, 1),
		"rd_idosa":                 fmtNullDecBR(rdIdosa, 1),
		"pct_pia":                  fmtNullDecBR(pctPia, 1),
		"cadunico_ano_mes":         fmtAnoMesYYYYMM(fmtNullStr(cadAnoMes)),
		"cadunico_fam_total":       fmtNullIntBR(cadTotal),
		"cadunico_fam_pobreza":     fmtNullIntBR(cadPobreza),
		"cadunico_fam_baixa_renda": fmtNullIntBR(cadBaixa),
		"bf_familias":              fmtNullIntBR(bfFam),
		"bf_primeira_infancia":     fmtNullIntBR(bfPrimInf),
		"bf_ano_mes":               fmtAnoMesYYYYMM(fmtNullStr(bfAnoMes)),
		"mvi":                      fmtNullIntBR(mvi),
		"tx_mvi_razao":             fmtNullDecBR(txMvi, 1),
		"pnadc_uf_trimestre":       fmtNullStr(pnadcTrim),
		"pnadc_uf_desocupacao":     fmtNullDecBR(pnadcDesoc, 1),
		"pnadc_uf_subutilizacao":   fmtNullDecBR(pnadcSubutil, 1),
		"pnadc_uf_participacao":    fmtNullDecBR(pnadcPart, 1),
		"lacuna_crescimento_pop":   "Nota: taxa de crescimento populacional 2010–2022 não consta nesta camada.",
		"n_novos_setores":          ptBRIntStr(int64(nNovos)),
		"novos_setores_lista":      novosLista,
		"n_setores_extintos":       ptBRIntStr(int64(nExtintos)),
		"extintos_setores_lista":   extintosLista,
		"emergentes_ql_lista":      emergentesLista,
		"vetor_bioeconomia_clima":  perfil.Vetores.BioeconomiaClima,
		"nota_renovaveis_txt":      notaRenov,
		"capag_a_b_n":              fmtNullInt64BR(capagAB),
		"capag_c_n":                fmtNullInt64BR(capagC),
		"capag_nd_n":               fmtNullInt64BR(capagND),
		"ano_fisc_ref":             anoFiscRef,
		"n_mun_fisc":               fmtNullInt64BR(nMunFisc),
		"siconfi_rcl_bi":           fmtNullDivDecBR(siconfiRcl, 1e9, 2),
		"siconfi_impostos_rcl_pct": fmtNullDecBR(siconfiImpPct, 1),
		"siconfi_invest_rcl_pct":   fmtNullDecBR(siconfiInvPct, 1),
		"siconfi_pessoal_rcl_pct":  fmtNullDecBR(siconfiPesPct, 1),
		"cota_icms_mi":             fmtNullDivDecBR(cotaIcms, 1e6, 1),
		"ano_rec_ref":              anoRecRef,
		"vetor_fiscal_reforma":     perfil.Vetores.FiscalReforma,
	}

	blocoA := []gin.H{
		{"id": "a1_rede_urbana", "titulo": "Rede Urbana & Polarização (REGIC)", "texto": interpolarTemplate(diagTemplates.Blocos.BlocoA["a1_rede_urbana"], vars)},
		{"id": "a2_base_produtiva", "titulo": "Base Produtiva, Vocações & Sofisticação", "texto": interpolarTemplate(diagTemplates.Blocos.BlocoA["a2_base_produtiva"], vars)},
		{"id": "a3_capacidade_instalada", "titulo": "Capital Humano, Conectividade & Logística", "texto": interpolarTemplate(diagTemplates.Blocos.BlocoA["a3_capacidade_instalada"], vars)},
		{"id": "a4_dinamica_shift_share", "titulo": "Dinâmica de Emprego (Shift-Share)", "texto": interpolarTemplate(diagTemplates.Blocos.BlocoA["a4_dinamica_shift_share"], vars)},
	}

	blocoB := []gin.H{
		{"id": "b1_concentracao_risco", "titulo": "Concentração Setorial & Matriz QL × HHI", "texto": interpolarTemplate(diagTemplates.Blocos.BlocoB["b1_concentracao_risco"], vars)},
		{"id": "b2_demografia_social", "titulo": "Demografia, Proteção Social & Segurança", "texto": interpolarTemplate(diagTemplates.Blocos.BlocoB["b2_demografia_social"], vars)},
		{"id": "b3_emergentes", "titulo": "Setores Novos, Extintos & Nichos Emergentes", "texto": interpolarTemplate(diagTemplates.Blocos.BlocoB["b3_emergentes"], vars)},
		{"id": "b4_vetores_futuro_financas", "titulo": "Território, Clima & Capacidade Fiscal", "texto": interpolarTemplate(diagTemplates.Blocos.BlocoB["b4_vetores_futuro_financas"], vars)},
	}

	alertas := make([]string, 0, 4)
	if a := diagTemplates.AlertasMetodologicos["formalidade"]; a != "" {
		alertas = append(alertas, a)
	}
	if !massaCritica {
		if a := diagTemplates.AlertasMetodologicos["sem_massa_critica"]; a != "" {
			alertas = append(alertas, a)
		}
	}
	if (anoIni > 0 && anoIni <= 2022 && anoFim >= 2019) || (ano >= 2019 && ano <= 2022) {
		if a := diagTemplates.AlertasMetodologicos["esocial"]; a != "" {
			alertas = append(alertas, a)
		}
	}
	if a := diagTemplates.AlertasMetodologicos["pib_vab"]; a != "" {
		alertas = append(alertas, a)
	}

	return gin.H{
		"versao": diagTemplates.Versao,
		"rd":     rd,
		"resumo": fmt.Sprintf("Síntese diagnóstica dinâmica da RD %s (%d, ref. %s).", rd, ano, ref),
		"bloco_a": gin.H{
			"titulo": "Capacidades Existentes",
			"itens":  blocoA,
		},
		"bloco_b": gin.H{
			"titulo": "Novas Capacidades, Riscos & Lacunas",
			"itens":  blocoB,
		},
		"alertas_ativos": alertas,
	}
}
