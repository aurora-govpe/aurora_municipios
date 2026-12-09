package handlers

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"math"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	_ "github.com/marcboeker/go-duckdb"
)

func setupEfiscoTestDB(t *testing.T) func() {
	t.Helper()
	origDuck := DuckDB

	db, err := sql.Open("duckdb", "")
	if err != nil {
		t.Fatalf("erro ao abrir DuckDB de teste: %v", err)
	}

	queries := []string{
		`CREATE TABLE v_efisco_bridge (
			chave_convenio VARCHAR,
			ano_clean INTEGER,
			gpoacao_cd VARCHAR,
			gposubacao_cd VARCHAR,
			mod_clean VARCHAR,
			id_credor INTEGER,
			nu_documento_credor VARCHAR,
			is_credor_municipal BOOLEAN,
			ibge6_repasse VARCHAR,
			municipio_repasse VARCHAR,
			val_clean DOUBLE
		)`,
		`CREATE TABLE v_efisco_dim_credor (
			id_credor INTEGER,
			nu_documento_credor VARCHAR,
			pessoa_nm_razao_social VARCHAR,
			ibge6_credor VARCHAR,
			municipio_credor VARCHAR,
			uf_credor_clean VARCHAR,
			codigo_natureza_juridica VARCHAR,
			natureza_juridica VARCHAR,
			is_credor_municipal BOOLEAN,
			ibge6_repasse VARCHAR,
			municipio_repasse VARCHAR,
			uf_repasse_clean VARCHAR
		)`,
		`CREATE TABLE v_efisco_liquidacao (
			ano_clean INTEGER,
			sg_ugc VARCHAR,
			gpoacao_cd VARCHAR,
			gpoacaocad_nm VARCHAR,
			gposubacao_cd VARCHAR,
			gposubcad_nm VARCHAR,
			fichafinan_in_dea VARCHAR,
			fonterecur_cd VARCHAR,
			fonterecur_nm VARCHAR,
			nu_documento_credor VARCHAR,
			pessoa_nm_razao_social VARCHAR,
			mes_liquidacao VARCHAR,
			grdesp_cd VARCHAR,
			mod_clean VARCHAR,
			elemdesp_id VARCHAR,
			val_clean DOUBLE,
			chave_convenio VARCHAR
		)`,
		`INSERT INTO v_efisco_dim_credor VALUES
			(1, '11111111000101', 'PREFEITURA MUNICIPAL DE CARUARU', '260410', 'CARUARU', 'PE', '1244', 'Município', TRUE, '260410', 'CARUARU', 'PE'),
			(2, '22222222000102', 'FUNDO MUNICIPAL DE SAUDE DE CARUARU', '260410', 'CARUARU', 'PE', '1031', 'Órgão Público do Poder Executivo Municipal', TRUE, '260410', 'CARUARU', 'PE'),
			(3, '33333333000103', 'INSTITUTO SOCIAL EXEMPLO SP', '355030', 'SAO PAULO', 'SP', '3999', 'Associação Privada', FALSE, NULL, NULL, NULL)`,
		`INSERT INTO v_efisco_bridge VALUES
			('100-1', 2025, '100', '1', '40', 1, '11111111000101', TRUE, '260410', 'CARUARU', 1000.0),
			('100-1', 2025, '100', '1', '41', 2, '22222222000102', TRUE, '260410', 'CARUARU', 500.0),
			('200-2', 2026, '200', '2', '50', 3, '33333333000103', FALSE, NULL, NULL, 2500.0)`,
		`INSERT INTO v_efisco_liquidacao VALUES
			(2025, 'SES', '100', 'Apoio à Saúde', '1', 'Subação Emenda Parlamentar', 'N', '0500000000', 'Recursos não vinculados de Impostos', '11111111000101', 'PREFEITURA MUNICIPAL DE CARUARU', '03', '3', '40', '334041', 1000.0, '100-1'),
			(2025, 'SES', '100', 'Apoio à Saúde', '1', 'Subação Emenda Parlamentar', 'N', '0600000000', 'Transferências Fundo a Fundo SUS', '22222222000102', 'FUNDO MUNICIPAL DE SAUDE DE CARUARU', '04', '3', '41', '334141', 500.0, '100-1'),
			(2026, 'SEPLAG', '200', 'Fomento Social', '2', 'Parcerias', 'N', '0754005292', 'CEF Operação de Crédito', '33333333000103', 'INSTITUTO SOCIAL EXEMPLO SP', '01', '4', '50', '335043', 2500.0, '200-2')`,
	}

	for _, q := range queries {
		if _, err := db.Exec(q); err != nil {
			db.Close()
			t.Fatalf("erro ao popular DuckDB de teste: %v", err)
		}
	}

	DuckDB = db
	ResetGastosEstaduaisCache()

	return func() {
		DuckDB = origDuck
		ResetGastosEstaduaisCache()
		_ = db.Close()
	}
}

func TestGastosEstaduaisFiltros(t *testing.T) {
	cleanup := setupEfiscoTestDB(t)
	defer cleanup()

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/gastos-estaduais/filtros", GetGastosEstaduaisFiltros)

	req := httptest.NewRequest(http.MethodGet, "/gastos-estaduais/filtros", nil)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("esperado status 200, obtido %d: %s", w.Code, w.Body.String())
	}

	var resp struct {
		Disponivel  bool               `json:"disponivel"`
		Anos        []int              `json:"anos"`
		AnoPadrao   int                `json:"ano_padrao"`
		Modalidades []ModalidadeOption `json:"modalidades"`
		UGs         []string           `json:"ugs"`
		Fontes      []FonteOption      `json:"fontes"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("erro ao decodificar JSON: %v", err)
	}

	if !resp.Disponivel {
		t.Fatalf("esperado disponivel=true")
	}
	if resp.AnoPadrao != 2026 || len(resp.Anos) != 2 || resp.Anos[0] != 2026 || resp.Anos[1] != 2025 {
		t.Fatalf("anos inesperados: %+v (padrao=%d)", resp.Anos, resp.AnoPadrao)
	}
	if len(resp.Modalidades) != 5 {
		t.Fatalf("esperado 5 modalidades, obtido %d", len(resp.Modalidades))
	}
	if len(resp.UGs) != 2 || resp.UGs[0] != "SEPLAG" || resp.UGs[1] != "SES" {
		t.Fatalf("UGs inesperadas: %+v", resp.UGs)
	}
	if len(resp.Fontes) != 3 {
		t.Fatalf("esperado 3 fontes, obtido %d", len(resp.Fontes))
	}
}

func TestGastosEstaduaisResumoReconciliacaoNN(t *testing.T) {
	cleanup := setupEfiscoTestDB(t)
	defer cleanup()

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.POST("/gastos-estaduais/resumo", PostGastosEstaduaisResumo)

	body, _ := json.Marshal(GastosEstaduaisRequest{Ano: 2025})
	req := httptest.NewRequest(http.MethodPost, "/gastos-estaduais/resumo", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("esperado status 200, obtido %d: %s", w.Code, w.Body.String())
	}

	var resp struct {
		Disponivel bool `json:"disponivel"`
		KPIs       struct {
			ValorTotal    float64 `json:"valor_total"`
			QtdSubacoes   int64   `json:"qtd_subacoes"`
			QtdCredores   int64   `json:"qtd_credores"`
			QtdMunicipios int64   `json:"qtd_municipios"`
		} `json:"kpis"`
		Modalidades []ModalidadeResumo   `json:"modalidades"`
		SerieAnual  []SerieTemporalPonto `json:"serie_anual"`
		SerieMensal []SerieTemporalPonto `json:"serie_mensal"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("erro ao decodificar JSON: %v", err)
	}

	if !resp.Disponivel {
		t.Fatalf("esperado disponivel=true")
	}
	// Em 2025: chave '100-1' aparece com mod 40 (1000) e mod 41 (500) -> total 1500, 1 subação distinta, 2 credores, 1 município
	if math.Abs(resp.KPIs.ValorTotal-1500.0) > 0.01 {
		t.Fatalf("esperado valor_total=1500, obtido %.2f", resp.KPIs.ValorTotal)
	}
	if resp.KPIs.QtdSubacoes != 1 {
		t.Fatalf("esperado qtd_subacoes=1 (sem duplicar N:N), obtido %d", resp.KPIs.QtdSubacoes)
	}
	if resp.KPIs.QtdCredores != 2 || resp.KPIs.QtdMunicipios != 1 {
		t.Fatalf("credores/municipios inesperados: %+v", resp.KPIs)
	}

	var somaMods float64
	for _, m := range resp.Modalidades {
		somaMods += m.ValorLiquidado
	}
	if math.Abs(somaMods-resp.KPIs.ValorTotal) > 0.01 {
		t.Fatalf("reconciliação falhou: soma modalidades=%.2f vs total=%.2f", somaMods, resp.KPIs.ValorTotal)
	}
	if len(resp.SerieAnual) == 0 || len(resp.SerieMensal) == 0 {
		t.Fatalf("esperado serie_anual e serie_mensal preenchidas")
	}
}

func TestGastosEstaduaisMapaMunicipioSedeDetalhamento(t *testing.T) {
	cleanup := setupEfiscoTestDB(t)
	defer cleanup()

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.POST("/gastos-estaduais/mapa", PostGastosEstaduaisMapa)
	r.GET("/gastos-estaduais/municipio/:ibge6", GetGastosEstaduaisMunicipio)
	r.POST("/gastos-estaduais/sede-credor", PostGastosEstaduaisSedeCredor)
	r.POST("/gastos-estaduais/detalhamento", PostGastosEstaduaisDetalhamento)

	// 1. Mapa 2025 -> deve retornar Caruaru (260410) com R$ 1500 (Prefeitura 1000 + Fundo 500)
	body2025, _ := json.Marshal(GastosEstaduaisRequest{Ano: 2025})
	reqMapa := httptest.NewRequest(http.MethodPost, "/gastos-estaduais/mapa", bytes.NewReader(body2025))
	reqMapa.Header.Set("Content-Type", "application/json")
	wMapa := httptest.NewRecorder()
	r.ServeHTTP(wMapa, reqMapa)
	if wMapa.Code != http.StatusOK {
		t.Fatalf("mapa status %d: %s", wMapa.Code, wMapa.Body.String())
	}
	var respMapa struct {
		Municipios []MunicipioMapaItem `json:"municipios"`
	}
	if err := json.Unmarshal(wMapa.Body.Bytes(), &respMapa); err != nil {
		t.Fatalf("mapa json: %v", err)
	}
	if len(respMapa.Municipios) != 1 || respMapa.Municipios[0].IBGE6 != "260410" || math.Abs(respMapa.Municipios[0].ValorTotal-1500.0) > 0.01 {
		t.Fatalf("mapa inesperado: %+v", respMapa.Municipios)
	}

	// 2. Drill-down Município 260410 -> Prefeitura vs Fundo Municipal
	reqMun := httptest.NewRequest(http.MethodGet, "/gastos-estaduais/municipio/260410?ano=2025", nil)
	wMun := httptest.NewRecorder()
	r.ServeHTTP(wMun, reqMun)
	if wMun.Code != http.StatusOK {
		t.Fatalf("municipio status %d: %s", wMun.Code, wMun.Body.String())
	}
	var respMun struct {
		ValorTotal float64                  `json:"valor_total"`
		Credores   []CredorMunicipalDetalhe `json:"credores"`
	}
	if err := json.Unmarshal(wMun.Body.Bytes(), &respMun); err != nil {
		t.Fatalf("municipio json: %v", err)
	}
	if len(respMun.Credores) != 2 || math.Abs(respMun.ValorTotal-1500.0) > 0.01 {
		t.Fatalf("municipio inesperado: %+v", respMun)
	}

	// 3. Sede do Credor 2026 -> SP (Fora de PE = 2500)
	body2026, _ := json.Marshal(GastosEstaduaisRequest{Ano: 2026})
	reqSede := httptest.NewRequest(http.MethodPost, "/gastos-estaduais/sede-credor", bytes.NewReader(body2026))
	reqSede.Header.Set("Content-Type", "application/json")
	wSede := httptest.NewRecorder()
	r.ServeHTTP(wSede, reqSede)
	if wSede.Code != http.StatusOK {
		t.Fatalf("sede status %d: %s", wSede.Code, wSede.Body.String())
	}
	var respSede struct {
		ValorTotal float64            `json:"valor_total"`
		PorUF      []SedeCredorUFItem `json:"por_uf"`
	}
	if err := json.Unmarshal(wSede.Body.Bytes(), &respSede); err != nil {
		t.Fatalf("sede json: %v", err)
	}
	if len(respSede.PorUF) != 1 || respSede.PorUF[0].UF != "SP" {
		t.Fatalf("sede inesperado: %+v", respSede)
	}

	// 4. Detalhamento 2025
	reqDet := httptest.NewRequest(http.MethodPost, "/gastos-estaduais/detalhamento", bytes.NewReader(body2025))
	reqDet.Header.Set("Content-Type", "application/json")
	wDet := httptest.NewRecorder()
	r.ServeHTTP(wDet, reqDet)
	if wDet.Code != http.StatusOK {
		t.Fatalf("detalhamento status %d: %s", wDet.Code, wDet.Body.String())
	}
	var respDet struct {
		TotalRegistros int64              `json:"total_registros"`
		Itens          []DetalhamentoItem `json:"itens"`
	}
	if err := json.Unmarshal(wDet.Body.Bytes(), &respDet); err != nil {
		t.Fatalf("detalhamento json: %v", err)
	}
	if respDet.TotalRegistros != 2 || len(respDet.Itens) != 2 {
		t.Fatalf("detalhamento inesperado: %+v", respDet)
	}
}
