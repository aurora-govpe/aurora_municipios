package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	_ "github.com/marcboeker/go-duckdb"
)

func TestEconomiaRegionalOrientacoesTodasRDs(t *testing.T) {
	t.Setenv("AURORA_PARQUET_DIR", "../data/parquet")
	t.Setenv("AURORA_DATA_DIR", "C:/dados/aurora")

	origDuck := DuckDB
	db, err := sql.Open("duckdb", "")
	if err != nil {
		t.Fatalf("erro ao abrir DuckDB em memória: %v", err)
	}
	defer func() {
		DuckDB = origDuck
		_ = db.Close()
	}()
	DuckDB = db

	InitEconomiaRegionalData(db)
	if !ecoTablesReady {
		t.Fatalf("ecoTablesReady=false após InitEconomiaRegionalData")
	}

	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/economia-regional/rd", GetEconomiaRegionalRD)

	rds := []string{
		"Agreste Central",
		"Agreste Meridional",
		"Agreste Setentrional",
		"Mata Norte",
		"Mata Sul",
		"Metropolitana",
		"Sertão Central",
		"Sertão de Itaparica",
		"Sertão do Araripe",
		"Sertão do Moxotó",
		"Sertão do Pajeú",
		"Sertão do São Francisco",
	}

	cenarios := []struct {
		ano string
		fim string
		ref string
		mc  string
	}{
		{"2025", "2025", "PE", "true"},
		{"2025", "2025", "BR", "false"},
		{"2018", "2020", "PE", "true"},
		{"2018", "2020", "BR", "false"},
	}

	invalidTokens := []string{"{{", "}}", "<nil>", "NaN", "undefined", "+Inf", "-Inf"}

	for _, rd := range rds {
		for _, c := range cenarios {
			req := httptest.NewRequest(http.MethodGet, "/economia-regional/rd", nil)
			q := req.URL.Query()
			q.Set("rd", rd)
			q.Set("ano", c.ano)
			q.Set("ano_fim", c.fim)
			q.Set("janela", "5a")
			q.Set("referencia", c.ref)
			q.Set("massa_critica", c.mc)
			req.URL.RawQuery = q.Encode()

			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)

			if w.Code != http.StatusOK {
				t.Fatalf("RD=%s cenario=%+v status=%d body=%s", rd, c, w.Code, w.Body.String())
			}

			var payload struct {
				Orientacoes struct {
					BlocoA struct {
						Itens []struct {
							ID    string `json:"id"`
							Texto string `json:"texto"`
						} `json:"itens"`
					} `json:"bloco_a"`
					BlocoB struct {
						Itens []struct {
							ID    string `json:"id"`
							Texto string `json:"texto"`
						} `json:"itens"`
					} `json:"bloco_b"`
				} `json:"orientacoes"`
			}
			if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil {
				t.Fatalf("RD=%s erro json: %v", rd, err)
			}

			if len(payload.Orientacoes.BlocoA.Itens) != 4 || len(payload.Orientacoes.BlocoB.Itens) != 4 {
				t.Fatalf("RD=%s cenario=%+v esperado 4+4 itens, obtido %d+%d", rd, c, len(payload.Orientacoes.BlocoA.Itens), len(payload.Orientacoes.BlocoB.Itens))
			}

			todos := append(payload.Orientacoes.BlocoA.Itens, payload.Orientacoes.BlocoB.Itens...)
			for _, it := range todos {
				if strings.TrimSpace(it.Texto) == "" {
					t.Errorf("RD=%s cenario=%+v item=%s texto vazio", rd, c, it.ID)
				}
				for _, bad := range invalidTokens {
					if strings.Contains(it.Texto, bad) {
						t.Errorf("RD=%s cenario=%+v item=%s contém token inválido %q: %s", rd, c, it.ID, bad, it.Texto)
					}
				}
			}
		}
	}
}
