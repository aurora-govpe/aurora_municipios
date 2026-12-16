package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	_ "github.com/marcboeker/go-duckdb"
)

func setupRedesTestRouter(t *testing.T) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)

	db, err := sql.Open("duckdb", "")
	if err != nil {
		t.Fatalf("erro ao abrir DuckDB: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })

	DuckDB = db
	InitRedesData(db)
	if !redesTablesReady {
		t.Skip("Parquets de Pernambuco em Rede não encontrados neste ambiente")
	}

	r := gin.New()
	r.GET("/redes/resumo", GetRedesResumo)
	r.GET("/redes/municipios", GetRedesMunicipios)
	r.GET("/redes/municipio/:ibge6", GetRedesMunicipioDetalhe)
	r.GET("/redes/fluxos", GetRedesFluxos)
	r.GET("/redes/aderencia", GetRedesAderencia)
	r.GET("/redes/educacao-superior/areas", GetRedesEducacaoSuperiorAreas)
	r.GET("/redes/recorte", GetRedesRecorte)
	return r
}

func TestRedesEndpoints(t *testing.T) {
	r := setupRedesTestRouter(t)

	cases := []struct {
		name string
		url  string
		key  string
	}{
		{"resumo", "/redes/resumo", "redes"},
		{"municipios", "/redes/municipios", "municipios"},
		{"municipio_detalhe", "/redes/municipio/261160", "tematicas"},
		{"fluxos_sih", "/redes/fluxos?tipo=sih&subtipo=alta&limit=20", "arcos"},
		{"fluxos_tematica", "/redes/fluxos?tipo=tematica&subtipo=saude_alta&limit=20", "arcos"},
		{"fluxos_cnpj", "/redes/fluxos?tipo=cnpj&limit=20", "arcos"},
		{"fluxos_gestao", "/redes/fluxos?tipo=gestao&subtipo=gestao_empresarial&limit=20", "arcos"},
		{"aderencia", "/redes/aderencia?origem=rd", "aderencia"},
		{"edu_areas", "/redes/educacao-superior/areas?rede=Recife", "areas"},
		{"recorte_rd", "/redes/recorte?tipo=rd&valor=Agreste%20Central", "resumo"},
		{"recorte_rede", "/redes/recorte?tipo=rede_imediata&valor=Caruaru", "resumo"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, tc.url, nil)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)

			if w.Code != http.StatusOK {
				t.Fatalf("status esperado 200, obtido %d: %s", w.Code, w.Body.String())
			}
			var payload map[string]interface{}
			if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil {
				t.Fatalf("JSON inválido: %v", err)
			}
			if _, ok := payload[tc.key]; !ok {
				t.Fatalf("chave %q ausente no payload: %v", tc.key, payload)
			}
		})
	}
}
