package handlers

import (
	"encoding/json"
	"fmt"
	"log"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

// normalizarChaveChatbot replica norm() de comandos/sehab.R (sem acentos, minúsculas, sem espaços)
func normalizarChaveChatbot(s string) string {
	s = strings.TrimSpace(s)
	if s == "" || s == "-" {
		return ""
	}
	repl := strings.NewReplacer(
		"á", "a", "à", "a", "ã", "a", "â", "a", "ä", "a",
		"Á", "a", "À", "a", "Ã", "a", "Â", "a", "Ä", "a",
		"é", "e", "è", "e", "ê", "e", "ë", "e",
		"É", "e", "È", "e", "Ê", "e", "Ë", "e",
		"í", "i", "ì", "i", "î", "i", "ï", "i",
		"Í", "i", "Ì", "i", "Î", "i", "Ï", "i",
		"ó", "o", "ò", "o", "õ", "o", "ô", "o", "ö", "o",
		"Ó", "o", "Ò", "o", "Õ", "o", "Ô", "o", "Ö", "o",
		"ú", "u", "ù", "u", "û", "u", "ü", "u",
		"Ú", "u", "Ù", "u", "Û", "u", "Ü", "u",
		"ç", "c", "Ç", "c",
	)
	s = strings.ToLower(repl.Replace(s))
	return strings.Join(strings.Fields(s), "")
}

// extrairMunicipiosRNL replica extrair_munis_rnl() de comandos/sehab.R (split por , / & +)
func extrairMunicipiosRNL(municipio, municipio2 string) []string {
	bruto := strings.TrimSpace(municipio2)
	if bruto == "" || bruto == "-" {
		bruto = strings.TrimSpace(municipio)
	}
	if bruto == "" || bruto == "-" {
		return nil
	}
	partes := strings.FieldsFunc(bruto, func(r rune) bool {
		return r == ',' || r == '/' || r == '&' || r == '+'
	})
	out := make([]string, 0, len(partes))
	for _, p := range partes {
		k := normalizarChaveChatbot(p)
		if k != "" {
			out = append(out, k)
		}
	}
	return out
}

// FlexNumber converte números enviados como float, int ou string ("R$ 10.647.582,98", "10647582.98", "150", "")
type FlexNumber float64

func (fn *FlexNumber) UnmarshalJSON(b []byte) error {
	var raw interface{}
	if err := json.Unmarshal(b, &raw); err != nil {
		return err
	}

	switch v := raw.(type) {
	case float64:
		*fn = FlexNumber(v)
	case int:
		*fn = FlexNumber(v)
	case string:
		v = strings.TrimSpace(v)
		if v == "" || v == "-" || v == "NA" || v == "null" || v == "NaN" {
			*fn = 0
			return nil
		}

		v = strings.ReplaceAll(v, "R$", "")
		v = strings.ReplaceAll(v, "\u00a0", "")
		v = strings.ReplaceAll(v, " ", "")
		v = strings.TrimSpace(v)

		if strings.Contains(v, ",") && strings.Contains(v, ".") {
			v = strings.ReplaceAll(v, ".", "")
			v = strings.ReplaceAll(v, ",", ".")
		} else if strings.Contains(v, ",") {
			v = strings.ReplaceAll(v, ",", ".")
		} else if strings.Count(v, ".") > 1 {
			v = strings.ReplaceAll(v, ".", "")
		}

		f, err := strconv.ParseFloat(v, 64)
		if err != nil {
			*fn = 0
			return nil
		}
		*fn = FlexNumber(f)
	case nil:
		*fn = 0
	case bool:
		if v {
			*fn = 1
		} else {
			*fn = 0
		}
	default:
		*fn = 0
		return nil
	}
	return nil
}

// ItemRegularizacao mapeia as colunas de df_regularizacoes.json
type ItemRegularizacao struct {
	Municipio       string     `json:"municipio"`
	Cidade          string     `json:"cidade"`
	NC              string     `json:"nc"`
	MunicipioNC     string     `json:"municipio_nc"`
	Local           string     `json:"local"`
	Regularizacoes  FlexNumber `json:"regularizacoes"`
	Mulheres        FlexNumber `json:"mulheres"`
	Status          string     `json:"status"`
	Situacao        string     `json:"situacao"`
	Classificacao   string     `json:"classificacao"`
	StatusDetalhado string      `json:"status_detalhado"`
	PercentExecucao FlexNumber  `json:"percent_execucao"`
	Lat             interface{} `json:"lat"`
	Long            interface{} `json:"long"`
}

// ClassifMetrica armazena os valores de previstos, entregues e %
type ClassifMetrica struct {
	Previstos int     `json:"previstos"`
	Entregues int     `json:"entregues"`
	Percent   float64 `json:"percent"`
}

// KPIsReurb consolidado com as métricas detalhadas
type KPIsReurb struct {
	TitulosPrevistos   int            `json:"titulos_previstos"`
	TitulosEntregues   int            `json:"titulos_entregues"`
	TitulosAndamento   int            `json:"titulos_andamento"`
	TotalMulheres      int            `json:"total_mulheres"`
	PercentMulheres    float64        `json:"percent_mulheres"`
	TotalNucleos       int            `json:"total_nucleos"`
	TotalMunicipios    int            `json:"total_municipios"`
	ClassifRegmel      ClassifMetrica `json:"classif_regmel"`
	ClassifFundiaria   ClassifMetrica `json:"classif_fundiaria"`
	ClassifReurb       ClassifMetrica `json:"classif_reurb"`
	ClassifImobiliaria ClassifMetrica `json:"classif_imobiliaria"`
}

// HabitacaoItem mapeia os campos do df_habitacao.parquet / df_habitacao.json
type HabitacaoItem struct {
	CodIBGE                     interface{} `json:"ibge7"`
	Municipio                   string      `json:"municipio"`
	Municipio2                  string      `json:"municipio2"`
	Empreendimento              string      `json:"empreendimento"`
	Status                      string      `json:"status"`
	UH                          FlexNumber  `json:"uh"`
	ValorGlobalOrcado2          FlexNumber  `json:"valor_global_orcado3"`
	ValorContrapartida          FlexNumber  `json:"valor_contrapartida"`
	ValorTerrenosDoados2        FlexNumber  `json:"valor_terrenos_doados2"`
	Financiamento               string      `json:"financiamento"`
	Cadastrados                 FlexNumber  `json:"cadastrados"`
	Concluido                   FlexNumber  `json:"concluido"`
	ValorTotal                  FlexNumber  `json:"valor_total"`
	QuantidadeDeEmpreendimentos FlexNumber  `json:"quantidade_de_empreendimentos"`
	Programa                    string      `json:"programa"`
	Lat                         FlexNumber  `json:"lat"`
	Long                        FlexNumber  `json:"long"`
}

type HabitacaoKPIs struct {
	TotalUH            int     `json:"total_uh"`
	EntreguesUH        int     `json:"entregues_uh"`
	ConstrucaoUH       int     `json:"construcao_uh"`
	InvestimentoTotal  float64 `json:"investimento_total"`
	ContrapartidaTotal float64 `json:"contrapartida_total"`
	MunicipiosCobertos int     `json:"municipios_cobertos"`
}

type ReformaNoLarKPIs struct {
	Cadastrados         int     `json:"cadastrados"`
	ReformasRealizadas  int     `json:"reformas_realizadas"`
	ValorContratual     float64 `json:"valor_contratual"`
	ValorTotalMedido    float64 `json:"valor_total_medido"`
	MunicipiosAtendidos int     `json:"municipios_atendidos"`
}

type EntradaGarantidaKPIs struct {
	TotalUH                  int     `json:"total_uh"`
	QuantidadeEmpreendimento int     `json:"quantidade_empreendimento"`
	ValorTotal               float64 `json:"valor_total"`
	MunicipiosAtendidos      int     `json:"municipios_atendidos"`
}

type FarkPIs struct {
	TotalUH                  int     `json:"total_uh"`
	QuantidadeEmpreendimento int     `json:"quantidade_empreendimento"`
	RecursoFederal           float64 `json:"recurso_federal"`
	ContrapartidaObras       float64 `json:"contrapartida_obras"`
	ContrapartidaTerrenos    float64 `json:"contrapartida_terrenos"`
	MunicipiosAtendidos      int     `json:"municipios_atendidos"`
}

type FdsKPIs struct {
	TotalUH                  int     `json:"total_uh"`
	QuantidadeEmpreendimento int     `json:"quantidade_empreendimento"`
	ContrapartidaObras       float64 `json:"contrapartida_obras"`
	MunicipiosAtendidos      int     `json:"municipios_atendidos"`
}

type Sub50KPIs struct {
	TotalUH                  int     `json:"total_uh"`
	QuantidadeEmpreendimento int     `json:"quantidade_empreendimento"`
	ValorTotalLicitacao      float64 `json:"valor_total_licitacao"`
	ContrapartidaObras       float64 `json:"contrapartida_obras"`
	MunicipiosAtendidos      int     `json:"municipios_atendidos"`
}

type RetomadasKPIs struct {
	TotalUH                  int     `json:"total_uh"`
	QuantidadeEmpreendimento int     `json:"quantidade_empreendimento"`
	RecursoFederal           float64 `json:"recurso_federal"`
	ContrapartidaObras       float64 `json:"contrapartida_obras"`
	MunicipiosAtendidos      int     `json:"municipios_atendidos"`
}

// HabitacaoResponse consolidado
type HabitacaoResponse struct {
	Projetos          []HabitacaoItem      `json:"projetos"`
	KPIs              HabitacaoKPIs        `json:"kpis"`
	KPIsReformaLar    ReformaNoLarKPIs     `json:"kpis_reforma_no_lar"`
	KPIsEntradaGarant EntradaGarantidaKPIs `json:"kpis_entrada_garantida"`
	KPIsFAR           FarkPIs              `json:"kpis_far"`
	KPIsFDS           FdsKPIs              `json:"kpis_fds"`
	KPIsSub50         Sub50KPIs            `json:"kpis_sub50"`
	KPIsRetomadas     RetomadasKPIs        `json:"kpis_retomadas"`
	Regularizacoes    []ItemRegularizacao  `json:"regularizacoes"`
	KPIsReurb         KPIsReurb            `json:"kpis_reurb"`
	GeoJSON           interface{}          `json:"geojson"`
}

var (
	habitacaoCacheOnce sync.Once
	habitacaoPayload   []byte
	habitacaoErr       error
)

func GetHabitacaoResumo(c *gin.Context) {
	habitacaoCacheOnce.Do(func() {
		log.Println("⚡ [Habitação] Carregando dados e GeoJSON em memória...")

		// 1. Habitação (prioriza Parquet, fallback JSON)
		var rawHab []byte
		var err error
		if pqPath, ok := resolveParquetPath("df_habitacao.parquet"); ok {
			rawHab, err = queryParquetAsJSON(fmt.Sprintf("SELECT * FROM read_parquet('%s')", escapeDuckPath(pqPath)))
		} else {
			err = fmt.Errorf("df_habitacao.parquet não encontrado")
		}
		if err != nil || len(rawHab) <= 2 {
			rawHab, err = readFileFromPaths(
				"data/json/df_habitacao.json",
				"../data/json/df_habitacao.json",
				"C:/dados/aurora/json/df_habitacao.json",
			)
		}
		if err != nil {
			log.Printf("⚠️ Erro ao carregar base de habitação: %v", err)
			habitacaoErr = err
			return
		}

		var itens []HabitacaoItem
		if err := json.Unmarshal(rawHab, &itens); err != nil {
			log.Printf("⚠️ Erro ao decodificar base de habitação: %v", err)
			habitacaoErr = err
			return
		}

		// 2. Regularizações (prioriza Parquet, fallback JSON; filtra linhas totalmente vazias)
		var regularizacoes []ItemRegularizacao
		var rawReurb []byte
		var errReurb error
		if pqPath, ok := resolveParquetPath("df_regularizacoes.parquet"); ok {
			rawReurb, errReurb = queryParquetAsJSON(fmt.Sprintf("SELECT * FROM read_parquet('%s')", escapeDuckPath(pqPath)))
		} else {
			errReurb = fmt.Errorf("df_regularizacoes.parquet não encontrado")
		}
		if errReurb != nil || len(rawReurb) <= 2 {
			rawReurb, errReurb = readFileFromPaths(
				"data/json/df_regularizacoes.json",
				"../data/json/df_regularizacoes.json",
				"C:/dados/aurora/json/df_regularizacoes.json",
			)
		}
		if errReurb != nil {
			log.Printf("⚠️ Aviso: df_regularizacoes.json não encontrado: %v", errReurb)
		} else {
			var todasReg []ItemRegularizacao
			if err := json.Unmarshal(rawReurb, &todasReg); err != nil {
				log.Printf("⚠️ Erro ao decodificar df_regularizacoes.json: %v", err)
			} else {
				filtradas := make([]ItemRegularizacao, 0, len(todasReg))
				for _, r := range todasReg {
					munOk := strings.TrimSpace(r.Municipio) != "" && strings.TrimSpace(r.Municipio) != "-"
					cidOk := strings.TrimSpace(r.Cidade) != "" && strings.TrimSpace(r.Cidade) != "-"
					temQtd := r.Regularizacoes > 0 || r.Mulheres > 0
					if !munOk && !cidOk && !temQtd {
						continue
					}
					// Evita repetir "Poligonal Consolidada" quando existe informação melhor de núcleo/status
					if strings.TrimSpace(r.Local) == "" || strings.EqualFold(strings.TrimSpace(r.Local), "poligonal consolidada") {
						if strings.TrimSpace(r.MunicipioNC) != "" {
							r.Local = strings.TrimSpace(r.MunicipioNC)
						} else if strings.TrimSpace(r.NC) != "" {
							r.Local = strings.TrimSpace(r.NC)
						} else if strings.TrimSpace(r.StatusDetalhado) != "" {
							r.Local = strings.TrimSpace(r.StatusDetalhado)
						} else {
							r.Local = "Núcleo não especificado"
						}
					}
					filtradas = append(filtradas, r)
				}
				regularizacoes = filtradas
			}
		}

		// 3. GeoJSON dos Municípios
		rawGeo, errGeo := readFileFromPaths(
			"data/geojson/pernambuco_municipios.geojson",
			"../data/geojson/pernambuco_municipios.geojson",
			"app_aurora_municipios/data/geojson/pernambuco_municipios.geojson",
			"C:/dados/aurora/geojson/pernambuco_municipios.geojson",
		)
		var geojsonParsed interface{}
		if errGeo != nil {
			log.Printf("⚠️ Aviso: pernambuco_municipios.geojson não encontrado: %v", errGeo)
		} else {
			if err := json.Unmarshal(rawGeo, &geojsonParsed); err != nil {
				log.Printf("⚠️ Erro ao decodificar pernambuco_municipios.geojson: %v", err)
			}
		}

		kpis := HabitacaoKPIs{}
		kpisRNL := ReformaNoLarKPIs{}
		kpisENT := EntradaGarantidaKPIs{}
		kpisFAR := FarkPIs{}
		kpisFDS := FdsKPIs{}
		kpisSub50 := Sub50KPIs{}
		kpisRetomadas := RetomadasKPIs{}

		munsGeralMap := make(map[string]bool)
		munsRNLMap := make(map[string]bool)
		munsENTMap := make(map[string]bool)
		munsFARMap := make(map[string]bool)
		munsFDSMap := make(map[string]bool)
		munsSub50Map := make(map[string]bool)
		munsRetomadasMap := make(map[string]bool)

		for i := range itens {
			// Regra idêntica ao chatbot (comandos/sehab.R): preenche municipio vazio com municipio2
			mun := strings.TrimSpace(itens[i].Municipio)
			mun2 := strings.TrimSpace(itens[i].Municipio2)
			if mun == "" && mun2 != "" {
				mun = mun2
			}
			munLimpo := normalizarChaveChatbot(mun)
			qtdUH := int(itens[i].UH)

			kpis.TotalUH += qtdUH
			kpis.InvestimentoTotal += float64(itens[i].ValorGlobalOrcado2)
			kpis.ContrapartidaTotal += float64(itens[i].ValorContrapartida)

			if munLimpo != "" {
				munsGeralMap[munLimpo] = true
			}

			s := strings.ToLower(strings.TrimSpace(itens[i].Status))
			if strings.Contains(s, "conclu") || strings.Contains(s, "entregue") {
				kpis.EntreguesUH += qtdUH
				itens[i].Status = "Concluído"
			} else {
				kpis.ConstrucaoUH += qtdUH
				itens[i].Status = "Em Construção"
			}

			fin := strings.ToUpper(strings.TrimSpace(itens[i].Financiamento))

			// RNL (Reforma no Lar) — municípios contados via split de municipio2/municipio (sehab.R)
			if fin == "RNL" || strings.Contains(fin, "RNL") {
				kpisRNL.Cadastrados += int(itens[i].Cadastrados)
				kpisRNL.ReformasRealizadas += int(itens[i].Concluido)
				kpisRNL.ValorContratual += float64(itens[i].ValorContrapartida)
				kpisRNL.ValorTotalMedido += float64(itens[i].ValorTotal)
				for _, mRNL := range extrairMunicipiosRNL(itens[i].Municipio, itens[i].Municipio2) {
					munsRNLMap[mRNL] = true
				}
			}

			// ENT (Entrada Garantida) — empreendimentos via soma da coluna quantidade_de_empreendimentos (sehab.R)
			if fin == "ENT" || strings.Contains(fin, "ENT") {
				kpisENT.TotalUH += qtdUH
				kpisENT.QuantidadeEmpreendimento += int(itens[i].QuantidadeDeEmpreendimentos)
				kpisENT.ValorTotal += float64(itens[i].ValorGlobalOrcado2)
				if munLimpo != "" {
					munsENTMap[munLimpo] = true
				}
			}

			// FAR — empreendimentos = contagem de linhas (nrow no sehab.R)
			if fin == "FAR" || strings.Contains(fin, "FAR") {
				kpisFAR.TotalUH += qtdUH
				kpisFAR.QuantidadeEmpreendimento++
				kpisFAR.RecursoFederal += float64(itens[i].ValorGlobalOrcado2)
				kpisFAR.ContrapartidaObras += float64(itens[i].ValorContrapartida)
				kpisFAR.ContrapartidaTerrenos += float64(itens[i].ValorTerrenosDoados2)
				if munLimpo != "" {
					munsFARMap[munLimpo] = true
				}
			}

			// FDS — empreendimentos = contagem de linhas (nrow no sehab.R)
			if fin == "FDS" || strings.Contains(fin, "FDS") {
				kpisFDS.TotalUH += qtdUH
				kpisFDS.QuantidadeEmpreendimento++
				kpisFDS.ContrapartidaObras += float64(itens[i].ValorContrapartida)
				if munLimpo != "" {
					munsFDSMap[munLimpo] = true
				}
			}

			// SUB-50 — empreendimentos = contagem de linhas (nrow no sehab.R)
			if fin == "SUB" || strings.Contains(fin, "SUB") || strings.Contains(fin, "50") {
				kpisSub50.TotalUH += qtdUH
				kpisSub50.QuantidadeEmpreendimento++
				kpisSub50.ValorTotalLicitacao += float64(itens[i].ValorGlobalOrcado2)
				kpisSub50.ContrapartidaObras += float64(itens[i].ValorContrapartida)
				if munLimpo != "" {
					munsSub50Map[munLimpo] = true
				}
			}

			// RETOMADAS — empreendimentos = contagem de linhas (nrow no sehab.R)
			if fin == "RET" || strings.Contains(fin, "RET") {
				kpisRetomadas.TotalUH += qtdUH
				kpisRetomadas.QuantidadeEmpreendimento++
				kpisRetomadas.RecursoFederal += float64(itens[i].ValorTotal)
				kpisRetomadas.ContrapartidaObras += float64(itens[i].ValorContrapartida)
				if munLimpo != "" {
					munsRetomadasMap[munLimpo] = true
				}
			}
		}

		kpis.MunicipiosCobertos = len(munsGeralMap)
		kpisRNL.MunicipiosAtendidos = len(munsRNLMap)
		kpisENT.MunicipiosAtendidos = len(munsENTMap)
		kpisFAR.MunicipiosAtendidos = len(munsFARMap)
		kpisFDS.MunicipiosAtendidos = len(munsFDSMap)
		kpisSub50.MunicipiosAtendidos = len(munsSub50Map)
		kpisRetomadas.MunicipiosAtendidos = len(munsRetomadasMap)

		// 4. Processamento dos KPIs de REURB (alinhado com comandos/perpart.R do aurora_chatbot)
		kpisReurb := KPIsReurb{}
		munsReurbMap := make(map[string]bool)
		nucleosMap := make(map[string]bool)
		var mulheresRealizadas float64

		for _, reg := range regularizacoes {
			titulos := int(reg.Regularizacoes)

			kpisReurb.TitulosPrevistos += titulos

			// Município (mesma regra de perpart.R: n_distinct(municipio))
			munNome := strings.TrimSpace(reg.Municipio)
			if munNome == "" {
				munNome = strings.TrimSpace(reg.Cidade)
			}
			if munNome != "" && munNome != "-" {
				munsReurbMap[normalizarChaveChatbot(munNome)] = true
			}

			// Núcleo (mesma regra de perpart.R: n_distinct(municipio_nc, na.rm = TRUE), sem contar placeholders sintéticos)
			ncNome := strings.TrimSpace(reg.MunicipioNC)
			if ncNome == "" {
				ncNome = strings.TrimSpace(reg.NC)
			}
			if ncNome != "" && ncNome != "-" {
				nucleosMap[normalizarChaveChatbot(ncNome)] = true
			}

			sit := strings.ToLower(strings.TrimSpace(reg.Situacao))
			isEntregue := strings.Contains(sit, "realizado") || strings.Contains(sit, "conclu") || strings.Contains(sit, "entregue")

			if isEntregue {
				kpisReurb.TitulosEntregues += titulos
				// Mesma regra de perpart.R: soma mulheres apenas em situacao == "Realizados" (em float64, sem truncar por linha)
				mulheresRealizadas += float64(reg.Mulheres)
			} else if strings.Contains(sit, "andamento") || strings.Contains(sit, "execu") {
				kpisReurb.TitulosAndamento += titulos
			}

			cls := strings.ToUpper(strings.TrimSpace(reg.Classificacao))
			if strings.Contains(cls, "REGMEL") {
				kpisReurb.ClassifRegmel.Previstos += titulos
				if isEntregue {
					kpisReurb.ClassifRegmel.Entregues += titulos
				}
			} else if strings.Contains(cls, "REURB") {
				kpisReurb.ClassifReurb.Previstos += titulos
				if isEntregue {
					kpisReurb.ClassifReurb.Entregues += titulos
				}
			} else if strings.Contains(cls, "IMOBILI") {
				kpisReurb.ClassifImobiliaria.Previstos += titulos
				if isEntregue {
					kpisReurb.ClassifImobiliaria.Entregues += titulos
				}
			} else if strings.Contains(cls, "FUNDI") {
				kpisReurb.ClassifFundiaria.Previstos += titulos
				if isEntregue {
					kpisReurb.ClassifFundiaria.Entregues += titulos
				}
			}
		}

		calcPct := func(m *ClassifMetrica) {
			if m.Previstos > 0 {
				m.Percent = (float64(m.Entregues) / float64(m.Previstos)) * 100.0
			}
		}
		calcPct(&kpisReurb.ClassifRegmel)
		calcPct(&kpisReurb.ClassifFundiaria)
		calcPct(&kpisReurb.ClassifReurb)
		calcPct(&kpisReurb.ClassifImobiliaria)

		kpisReurb.TotalMunicipios = len(munsReurbMap)
		kpisReurb.TotalNucleos = len(nucleosMap)
		kpisReurb.TotalMulheres = int(math.Round(mulheresRealizadas))
		if kpisReurb.TitulosEntregues > 0 {
			kpisReurb.PercentMulheres = (mulheresRealizadas / float64(kpisReurb.TitulosEntregues)) * 100.0
		}

		resp := HabitacaoResponse{
			Projetos:          itens,
			KPIs:              kpis,
			KPIsReformaLar:    kpisRNL,
			KPIsEntradaGarant: kpisENT,
			KPIsFAR:           kpisFAR,
			KPIsFDS:           kpisFDS,
			KPIsSub50:         kpisSub50,
			KPIsRetomadas:     kpisRetomadas,
			Regularizacoes:    regularizacoes,
			KPIsReurb:         kpisReurb,
			GeoJSON:           geojsonParsed,
		}

		habitacaoPayload, habitacaoErr = json.Marshal(resp)
		if habitacaoErr != nil {
			log.Printf("⚠️ Erro ao serializar HabitacaoResponse: %v", habitacaoErr)
		} else {
			log.Printf("✅ [Habitação & REURB] Sucesso: %d títulos previstos (%d entregues, %d em andamento) | Mulheres: %d",
				kpisReurb.TitulosPrevistos, kpisReurb.TitulosEntregues, kpisReurb.TitulosAndamento, kpisReurb.TotalMulheres)
		}
	})

	if habitacaoErr != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error":   "Falha ao carregar dados de Habitação",
			"details": habitacaoErr.Error(),
		})
		return
	}

	c.Data(http.StatusOK, "application/json; charset=utf-8", habitacaoPayload)
}
