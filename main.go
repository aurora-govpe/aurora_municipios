package main

import (
	"database/sql"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-contrib/gzip"
	"github.com/gin-gonic/gin"
	_ "github.com/marcboeker/go-duckdb"
	_ "modernc.org/sqlite"

	"aurora-municipios/handlers"
)

func main() {
	log.Println("⚡ Iniciando Aurora Municípios Backend em Go...")

	// 1. DuckDB em RAM
	duckDB, err := sql.Open("duckdb", "")
	if err != nil {
		log.Fatalf("❌ Erro fatal ao iniciar DuckDB: %v", err)
	}
	defer duckDB.Close()

	// 2. SQLite para metadados e cache IA
	sqliteDB, err := sql.Open("sqlite", "data/aurora_system.sqlite")
	if err != nil {
		log.Printf("⚠️ Aviso: Não foi possível abrir aurora_system.sqlite: %v", err)
	} else {
		defer sqliteDB.Close()
		_, _ = sqliteDB.Exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;")
	}

	handlers.SetDatabases(duckDB, sqliteDB)
	handlers.LoadConfig()

	log.Println("⚡ Carregando bases Parquet na memória RAM do DuckDB...")
	if err := handlers.InitData(); err != nil {
		log.Printf("⚠️ Aviso durante carga de dados: %v", err)
	}

	// 3. Gin Engine
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()

	r.Use(gin.Recovery())
	r.Use(gin.Logger())

	// Ativar compressão GZIP em todas as rotas
	r.Use(gzip.Gzip(gzip.DefaultCompression, gzip.WithDecompressFn(gzip.DefaultDecompressHandle)))

	// Carregar templates HTML nativos
	r.LoadHTMLGlob("templates/*")

	// Rota raiz e SPA fallbacks
	renderHome := func(c *gin.Context) {
		c.HTML(http.StatusOK, "base.html", gin.H{})
	}
	r.GET("/", renderHome)
	r.GET("/index.html", renderHome)
	r.GET("/app/aurora_municipios", renderHome)
	r.GET("/app/aurora_municipios/", renderHome)

	// 4. Registrar rotas resilientes em /api e /
	registerRoutes := func(rg *gin.RouterGroup) {
		// Módulo Municípios (Novo padrão) & Ficha Municipal (Retrocompatibilidade)
		rg.Any("/municipios/filtros", handlers.GetMunicipiosFiltros)
		rg.Any("/municipios/metadados", handlers.GetMunicipiosMetadados)
		rg.Any("/municipios/data", handlers.PostMunicipiosData)
		rg.Any("/municipios/resumo/capag", handlers.GetCapagResumo)
		rg.Any("/municipios/resumo/aguas", handlers.GetAguasResumo)
		rg.Any("/municipios/resumo/cozinhas", handlers.GetCozinhasResumo)
		rg.Any("/municipios/resumo/estradas", handlers.GetEstradasResumo)
		rg.Any("/municipios/resumo/habitacao", handlers.GetHabitacaoResumo)
		rg.GET("/habitacao/h3", handlers.GetHabitacaoH3)
		rg.GET("/obras-habitacao/resumo", handlers.GetObrasHabResumo)
		rg.GET("/obras-habitacao/pontos", handlers.GetObrasHabPontos)
		rg.GET("/obras-habitacao/h3", handlers.GetObrasHabH3)
		rg.GET("/obras-habitacao/h3/resumo", handlers.GetObrasHabH3Resumo)
		rg.GET("/obras-habitacao/municipio/:ibge6", handlers.GetObrasHabMunicipio)
		rg.Any("/municipios/resumo/obras", handlers.GetObrasResumo)
		rg.Any("/municipios/resumo/creches", handlers.GetCrechesResumo)
		rg.Any("/municipios/mapa_indicador", handlers.GetMapaIndicador)
		rg.Any("/municipios/mapa-indicador", handlers.GetMapaIndicador)

		rg.Any("/ficha/filtros", handlers.GetFichaFiltros)
		rg.Any("/ficha/metadados", handlers.GetFichaMetadados)
		rg.Any("/ficha/data", handlers.PostFichaData)
		rg.Any("/ficha/resumo/capag", handlers.GetCapagResumo)
		rg.Any("/ficha/resumo/aguas", handlers.GetAguasResumo)
		rg.Any("/ficha/resumo/cozinhas", handlers.GetCozinhasResumo)
		rg.Any("/ficha/resumo/estradas", handlers.GetEstradasResumo)
		rg.Any("/ficha/resumo/habitacao", handlers.GetHabitacaoResumo)
		rg.Any("/ficha/resumo/obras", handlers.GetObrasResumo)
		rg.Any("/ficha/mapa_indicador", handlers.GetMapaIndicador)
		rg.Any("/ficha/mapa-indicador", handlers.GetMapaIndicador)

		// Regiões de Desenvolvimento
		rg.Any("/regioes/filtros", handlers.GetRegioesFiltros)
		rg.Any("/regioes/data", handlers.PostRegioesData)
		rg.Any("/regioes/resumo", handlers.PostRegioesResumo)
		rg.Any("/regioes/regic-base", handlers.GetRegioesRegicBase)
		rg.Any("/regioes/regic-fluxos", handlers.GetRegioesRegicFluxos)
		rg.Any("/regioes/mapa-indicador", handlers.PostRegioesMapaIndicador)
		rg.Any("/regioes/mapa-regionalizacao", handlers.GetRegioesMapaRegionalizacao)
		rg.Any("/regioes/matriz", handlers.PostRegioesMatriz)

		// Economia Regional por RD (QL, HHI, Shift-Share, Base Setorial)
		rg.Any("/economia-regional/filtros", handlers.GetEconomiaRegionalFiltros)
		rg.Any("/economia-regional/rd", handlers.GetEconomiaRegionalRD)
		rg.Any("/economia-regional/resumo-rd", handlers.GetEconomiaRegionalResumoRD)
		rg.Any("/economia-regional/mapa", handlers.GetEconomiaRegionalMapa)
		rg.Any("/economia-regional/comparar", handlers.GetEconomiaRegionalComparar)

		// Pernambuco em Rede (Redes Urbanas, Fluxos SUS, CNPJ, Gestão, Educação & Infra)
		rg.Any("/redes/resumo", handlers.GetRedesResumo)
		rg.Any("/redes/municipios", handlers.GetRedesMunicipios)
		rg.Any("/redes/municipio/:ibge6", handlers.GetRedesMunicipioDetalhe)
		rg.Any("/redes/fluxos", handlers.GetRedesFluxos)
		rg.Any("/redes/aderencia", handlers.GetRedesAderencia)
		rg.Any("/redes/educacao-superior/areas", handlers.GetRedesEducacaoSuperiorAreas)
		rg.Any("/redes/recorte", handlers.GetRedesRecorte)
		rg.Any("/redes/comparar-divisoes", handlers.GetRedesCompararDivisoes)
		rg.Any("/redes/ficha-rede", handlers.GetRedesFichaRede)

		// Módulo Gastos Estaduais (Convênios e Liquidações e-Fisco)
		rg.Any("/gastos-estaduais/filtros", handlers.GetGastosEstaduaisFiltros)
		rg.Any("/gastos-estaduais/resumo", handlers.PostGastosEstaduaisResumo)
		rg.Any("/gastos-estaduais/mapa", handlers.PostGastosEstaduaisMapa)
		rg.Any("/gastos-estaduais/municipio/:ibge6", handlers.GetGastosEstaduaisMunicipio)
		rg.Any("/gastos-estaduais/efeito-economico", handlers.PostGastosEstaduaisEfeitoEconomico)
		rg.Any("/gastos-estaduais/detalhamento", handlers.PostGastosEstaduaisDetalhamento)

		// Módulo UFs (Benchmarking Nacional & Fiscal)
		rg.Any("/ufs/filtros", handlers.GetUFsFiltros)
		rg.Any("/ufs/data", handlers.GetUFsData)
		rg.Any("/ufs/fiscal", handlers.GetUFsFiscal)
		rg.Any("/ufs/ranking", handlers.GetUFsRanking)
    rg.Any("/ufs/metadados", handlers.GetUFsMetadados)
    rg.Any("/data/json/:arquivo", handlers.GetUFsMetadados)
    rg.Any("/data/geojson/:arquivo", handlers.GetArquivoDataGeoJSON) 

		// Notas Técnicas (NTs) & Equipe (Sobre) — carregados dinamicamente de data/NTs e data/sobre
		rg.GET("/whoami", handlers.GetWhoAmI)
		rg.GET("/nts/catalogo", handlers.GetNTsCatalogo)
		rg.GET("/nts/:arquivo", handlers.GetNTArquivo)
		rg.GET("/sobre/equipe", handlers.GetSobreEquipe)

		// Assistente Inteligente Aurora
		rg.Any("/aurora/perguntar", handlers.PostAuroraPerguntar)
	}

	registerRoutes(r.Group("/app/aurora_municipios/api"))
	registerRoutes(r.Group("/app/aurora_municipios"))
	registerRoutes(r.Group("/api"))
	registerRoutes(r.Group("/"))

	// Healthcheck
	r.Any("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status":    "ok",
			"service":   "Go-Aurora-Municipios",
			"timestamp": time.Now().Format(time.RFC3339),
		})
	})

	// 5. Servir Frontend Estático com proteção contra 405
	r.NoRoute(func(c *gin.Context) {
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
			log.Printf("[404 Missing API Route] Method: %s, Path: %s", c.Request.Method, c.Request.URL.Path)
			c.JSON(http.StatusNotFound, gin.H{"error": "Rota não encontrada", "path": c.Request.URL.Path})
			return
		}

		path := c.Request.URL.Path
		if path == "/" || path == "/index.html" || path == "/app/aurora_municipios" || path == "/app/aurora_municipios/" {
			c.HTML(http.StatusOK, "base.html", gin.H{})
			return
		}

		if strings.HasPrefix(path, "/js/") || strings.HasPrefix(path, "/css/") {
			c.Header("Cache-Control", "no-cache, must-revalidate")
		} else if strings.HasPrefix(path, "/images/") {
			c.Header("Cache-Control", "public, max-age=86400")
		}

		fsPath := path
		if strings.HasPrefix(fsPath, "/app/aurora_municipios/") {
			fsPath = strings.TrimPrefix(fsPath, "/app/aurora_municipios")
		}

		c.FileFromFS(fsPath, http.Dir("./www"))
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8000"
	}

	log.Printf("🚀 Servidor Go rodando em http://0.0.0.0:%s", port)
	if err := r.Run("0.0.0.0:" + port); err != nil {
		log.Fatalf("Erro ao iniciar servidor HTTP: %v", err)
	}
}
