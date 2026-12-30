package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestGetCozinhasResumo(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/municipios/resumo/cozinhas", GetCozinhasResumo)

	req, _ := http.NewRequest(http.MethodGet, "/municipios/resumo/cozinhas", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("Esperado status 200, recebido %d: %s", w.Code, w.Body.String())
	}

	var resp CozinhasResponse
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("Erro ao decodificar JSON de resposta: %v", err)
	}

	if resp.KPIs.Total == 0 {
		t.Errorf("KPIs.Total não deveria ser zero")
	}

	if len(resp.Cozinhas) == 0 {
		t.Errorf("Lista de cozinhas não deveria ser vazia")
	}

	if resp.KPIsMaes.TotalBeneficiarias == 0 {
		t.Errorf("KPIsMaes.TotalBeneficiarias não deveria ser zero")
	}

	if len(resp.Maes) == 0 {
		t.Errorf("Lista de mães não deveria ser vazia")
	}

	if resp.KPIsCofin.TotalPago == 0 {
		t.Errorf("KPIsCofin.TotalPago não deveria ser zero")
	}

	if len(resp.CofinAnos) == 0 {
		t.Errorf("Lista de anos de cofinanciamento não deveria ser vazia")
	}

	if len(resp.CofinMuns) == 0 {
		t.Errorf("Lista de municípios de cofinanciamento não deveria ser vazia")
	}

	if len(resp.GeoJSONMun) == 0 {
		t.Errorf("GeoJSON de municípios não deveria ser vazio")
	}

	if len(resp.VulnerabilidadeMuns) != 185 {
		t.Errorf("Esperado 185 municípios na vulnerabilidade, recebido %d", len(resp.VulnerabilidadeMuns))
	} else {
		// Valida um item de amostra
		item := resp.VulnerabilidadeMuns[0]
		if item.IVCAD == 0 || item.RankIVCAD == 0 {
			t.Errorf("Item %s possui IVCAD ou RankIVCAD zerado", item.Municipio)
		}
		if item.TaxaMaes == 0 || item.RankTaxaMaes == 0 {
			t.Errorf("Item %s possui TaxaMaes ou RankTaxaMaes zerado", item.Municipio)
		}
	}

	t.Logf("Sucesso! Cozinhas: %d (func=%d, impl=%d), Mães: %d (R$ %.2f), PCP: %d (R$ %.2f), Transporte: %d (%d onibus, %d vans), Ilumina: %d/%d, Cofin Pago: R$ %.2f (%d anos, %d muns), Vuln: %d muns, GeoJSON bytes: %d",
		resp.KPIs.Total, resp.KPIs.Funcionamento, resp.KPIs.Implantacao,
		resp.KPIsMaes.TotalBeneficiarias, resp.KPIsMaes.TotalInvestido,
		resp.KPIsPCP.TotalBeneficiarios, resp.KPIsPCP.ValorPago,
		resp.KPIsTransporte.TotalVeiculos, resp.KPIsTransporte.TotalOnibus, resp.KPIsTransporte.TotalVans,
		resp.KPIsIluminacao.PontosExecutados, resp.KPIsIluminacao.PontosPrevistos,
		resp.KPIsCofin.TotalPago, len(resp.CofinAnos), len(resp.CofinMuns), len(resp.VulnerabilidadeMuns), len(resp.GeoJSONMun))

	if resp.KPIsMaes.TotalBeneficiarias < 160000 {
		t.Errorf("Mães de PE parece desatualizado (esperado >= 160.000 de df_iniciativas.parquet, recebido %d)", resp.KPIsMaes.TotalBeneficiarias)
	}
	if resp.KPIs.Funcionamento < 333 {
		t.Errorf("Cozinhas em funcionamento parece desatualizado (esperado >= 333 de df_cozinhas.parquet, recebido %d)", resp.KPIs.Funcionamento)
	}
	if resp.KPIsPCP.TotalBeneficiarios == 0 {
		t.Errorf("KPIsPCP.TotalBeneficiarios não deveria ser zero")
	}
	if resp.KPIsTransporte.TotalVeiculos == 0 {
		t.Errorf("KPIsTransporte.TotalVeiculos não deveria ser zero")
	}
	if resp.KPIsIluminacao.PontosExecutados == 0 {
		t.Errorf("KPIsIluminacao.PontosExecutados não deveria ser zero")
	}
}

func TestGetObrasCrechesHabitacaoResumo(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.GET("/municipios/resumo/obras", GetObrasResumo)
	router.GET("/municipios/resumo/creches", GetCrechesResumo)
	router.GET("/municipios/resumo/habitacao", GetHabitacaoResumo)

	// 1. Obras
	wObras := httptest.NewRecorder()
	reqObras, _ := http.NewRequest(http.MethodGet, "/municipios/resumo/obras", nil)
	router.ServeHTTP(wObras, reqObras)
	if wObras.Code != http.StatusOK {
		t.Fatalf("Obras: status %d: %s", wObras.Code, wObras.Body.String())
	}
	var obrasResp ObrasResponse
	if err := json.Unmarshal(wObras.Body.Bytes(), &obrasResp); err != nil {
		t.Fatalf("Obras unmarshal: %v", err)
	}
	if obrasResp.KPIs.TotalObras == 0 {
		t.Errorf("Obras: TotalObras zerado")
	}
	if obrasResp.KPIs.MunicipiosCobertos > 185 {
		t.Errorf("Obras: MunicipiosCobertos excede 185 (%d)", obrasResp.KPIs.MunicipiosCobertos)
	}
	t.Logf("Obras: total=%d, exec=%d, concl=%d, muns=%d, inv=R$ %.2f",
		obrasResp.KPIs.TotalObras, obrasResp.KPIs.EmExecucao, obrasResp.KPIs.Concluidas,
		obrasResp.KPIs.MunicipiosCobertos, obrasResp.KPIs.InvestimentoTotal)

	// 2. Creches
	wCreches := httptest.NewRecorder()
	reqCreches, _ := http.NewRequest(http.MethodGet, "/municipios/resumo/creches", nil)
	router.ServeHTTP(wCreches, reqCreches)
	if wCreches.Code != http.StatusOK {
		t.Fatalf("Creches: status %d: %s", wCreches.Code, wCreches.Body.String())
	}
	var crechesResp CrechesResponse
	if err := json.Unmarshal(wCreches.Body.Bytes(), &crechesResp); err != nil {
		t.Fatalf("Creches unmarshal: %v", err)
	}
	if crechesResp.KPIs.TotalCreches == 0 {
		t.Errorf("Creches: TotalCreches zerado")
	}
	t.Logf("Creches: total=%d, exec=%d, concl=%d, muns=%d, inv=R$ %.2f",
		crechesResp.KPIs.TotalCreches, crechesResp.KPIs.EmExecucao, crechesResp.KPIs.Concluidas,
		crechesResp.KPIs.MunicipiosCobertos, crechesResp.KPIs.InvestimentoTotal)

	// 3. Habitação & REURB
	wHab := httptest.NewRecorder()
	reqHab, _ := http.NewRequest(http.MethodGet, "/municipios/resumo/habitacao", nil)
	router.ServeHTTP(wHab, reqHab)
	if wHab.Code != http.StatusOK {
		t.Fatalf("Habitação: status %d: %s", wHab.Code, wHab.Body.String())
	}
	var habResp HabitacaoResponse
	if err := json.Unmarshal(wHab.Body.Bytes(), &habResp); err != nil {
		t.Fatalf("Habitação unmarshal: %v", err)
	}
	if habResp.KPIs.TotalUH == 0 || habResp.KPIsReformaLar.ReformasRealizadas == 0 || habResp.KPIsReurb.TitulosEntregues == 0 {
		t.Errorf("Habitação: KPIs inesperadamente zerados: %+v / %+v / %+v", habResp.KPIs, habResp.KPIsReformaLar, habResp.KPIsReurb)
	}
	if habResp.KPIs.MunicipiosCobertos < 74 {
		t.Errorf("Habitação: MunicipiosCobertos esperado >= 74 (incluindo municipio2 como no chatbot), obtido %d", habResp.KPIs.MunicipiosCobertos)
	}
	if habResp.KPIsReformaLar.MunicipiosAtendidos < 36 {
		t.Errorf("RNL: MunicipiosAtendidos esperado >= 36 (split de municipio2 como no chatbot), obtido %d", habResp.KPIsReformaLar.MunicipiosAtendidos)
	}
	if habResp.KPIsReurb.TotalNucleos < 130 {
		t.Errorf("PERPART: TotalNucleos esperado >= 130 (n_distinct municipio_nc como no chatbot), obtido %d", habResp.KPIsReurb.TotalNucleos)
	}
	if habResp.KPIsReurb.PercentMulheres < 50.0 {
		t.Errorf("PERPART: PercentMulheres esperado sobre realizados (~58.9%%), obtido %.2f%%", habResp.KPIsReurb.PercentMulheres)
	}
	t.Logf("Habitação: UH=%d, muns=%d | RNL: muns=%d, ref=%d | ENT: emp=%d, muns=%d | FAR=%d FDS=%d SUB=%d RET=%d | REURB: prev=%d, ent=%d, and=%d, muns=%d, nc=%d, mulheres=%d (%.1f%%)",
		habResp.KPIs.TotalUH, habResp.KPIs.MunicipiosCobertos,
		habResp.KPIsReformaLar.MunicipiosAtendidos, habResp.KPIsReformaLar.ReformasRealizadas,
		habResp.KPIsEntradaGarant.QuantidadeEmpreendimento, habResp.KPIsEntradaGarant.MunicipiosAtendidos,
		habResp.KPIsFAR.QuantidadeEmpreendimento, habResp.KPIsFDS.QuantidadeEmpreendimento,
		habResp.KPIsSub50.QuantidadeEmpreendimento, habResp.KPIsRetomadas.QuantidadeEmpreendimento,
		habResp.KPIsReurb.TitulosPrevistos, habResp.KPIsReurb.TitulosEntregues, habResp.KPIsReurb.TitulosAndamento,
		habResp.KPIsReurb.TotalMunicipios, habResp.KPIsReurb.TotalNucleos,
		habResp.KPIsReurb.TotalMulheres, habResp.KPIsReurb.PercentMulheres)
}
