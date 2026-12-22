package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

// A geometria e os atributos censitários já estão na malha de renda.
// A chave textual evita conversões numéricas de identificadores H3 no navegador.
type celulaHabitacao struct {
	Quintil           *int  `json:"quintil"`
	LocaisAtivo       int   `json:"locais_ativo"`
	RegistrosAtivo    int   `json:"registros_ativo"`
	ProximoAtivo      bool  `json:"proximo_ativo"`
	LacunaAtivo       bool  `json:"lacuna_q1_ativo"`
	LocaisCarteira    int   `json:"locais_carteira"`
	RegistrosCarteira int   `json:"registros_carteira"`
	ProximoCarteira   bool  `json:"proximo_carteira"`
	LacunaCarteira    bool  `json:"lacuna_q1_carteira"`
}

// Cada parte mantém apenas a última versão serializada, compartilhada entre requisições.
type cacheHabitacao struct {
	mu       sync.Mutex
	versao   string
	conteudo []byte
}

var resumoHabitacao, malhaHabitacao cacheHabitacao

func (cache *cacheHabitacao) obter(c *gin.Context, malha bool) ([]byte, error) {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if err := c.Request.Context().Err(); err != nil {
		return nil, err
	}
	nomes := []string{"habitacao_h3_pontos", "habitacao_h3_municipios", "habitacao_h3_quintis", "df_habitacao_pontos"}
	if malha {
		nomes = []string{"habitacao_h3_hexagonos"}
	}
	var chave strings.Builder
	tabelas := make(map[string]string)
	for _, nome := range nomes {
		path, ok := resolveParquetPath(nome + ".parquet")
		if !ok && nome == "df_habitacao_pontos" {
			continue
		}
		info, err := os.Stat(path)
		if err != nil {
			return nil, err
		}
		fmt.Fprintf(&chave, "%s:%d:%d|", path, info.Size(), info.ModTime().UnixNano())
		tabelas[nome] = "read_parquet('" + strings.ReplaceAll(path, "'", "''") + "')"
	}
	if cache.versao == chave.String() && cache.conteudo != nil {
		return cache.conteudo, nil
	}
	var dados []byte
	var err error
	if malha {
		dados, err = consultarMalhaHabitacao(c, tabelas["habitacao_h3_hexagonos"])
	} else {
		dados, err = consultarResumoHabitacao(tabelas)
	}
	if err == nil {
		cache.versao, cache.conteudo = chave.String(), dados
	}
	return dados, err
}

func GetHabitacaoH3(c *gin.Context) {
	indisponivel := func(err error) {
		log.Printf("[Habitação] Camada territorial indisponível: %v", err)
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Dados territoriais de habitação indisponíveis."})
	}
	if DuckDB == nil {
		indisponivel(errors.New("conexão indisponível"))
		return
	}
	parte := c.Query("parte")
	if parte != "" && parte != "resumo" && parte != "hexagonos" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Parte inválida."})
		return
	}
	var dados []byte
	var err error
	if parte != "hexagonos" {
		dados, err = resumoHabitacao.obter(c, false)
	}
	if err == nil && parte != "resumo" {
		var malha []byte
		malha, err = malhaHabitacao.obter(c, true)
		if parte == "hexagonos" {
			dados = malha
		} else if err == nil {
			// Junta dois objetos JSON não vazios sem modificar os buffers em cache.
			n := len(dados) - 1
			completo := make([]byte, n, n+len(malha))
			copy(completo, dados[:n])
			dados = append(append(completo, ','), malha[1:]...)
		}
	}
	if err != nil {
		indisponivel(err)
		return
	}
	c.Data(http.StatusOK, "application/json; charset=utf-8", dados)
}

func consultarResumoHabitacao(tabelas map[string]string) ([]byte, error) {
	resultado := gin.H{}
	for chave, consulta := range map[string]string{
		"pontos":     "SELECT id_registro, id_local, id_hex, quintil, fonte, municipio, ibge7, ibge7_hex, iniciativa, localidade, status, latitude, longitude, ativo FROM " + tabelas["habitacao_h3_pontos"],
		"municipios": "SELECT * FROM " + tabelas["habitacao_h3_municipios"],
		"quintis":    "SELECT * FROM " + tabelas["habitacao_h3_quintis"] + " ORDER BY quintil",
	} {
		dados, err := queryRowsToMaps(consulta)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", chave, err)
		}
		if len(dados) == 0 {
			return nil, fmt.Errorf("%s: dados ausentes", chave)
		}
		resultado[chave] = dados
	}
	// O cadastro original fornece os denominadores de cobertura, inclusive linhas sem coordenadas.
	if tabela := tabelas["df_habitacao_pontos"]; tabela != "" {
		fontes, err := queryRowsToMaps("SELECT fonte, count(*) AS total FROM " + tabela + " GROUP BY fonte ORDER BY fonte")
		if err != nil {
			log.Printf("[Habitação] Cobertura indisponível: %v", err)
			return json.Marshal(resultado)
		}
		resultado["fontes"] = fontes
	}
	return json.Marshal(resultado)
}

func consultarMalhaHabitacao(c *gin.Context, tabela string) ([]byte, error) {
	rows, err := DuckDB.QueryContext(c.Request.Context(), `SELECT id_hex, quintil,
		locais_ativo, registros_ativo, proximo_ativo, lacuna_q1_ativo,
		locais_carteira, registros_carteira, proximo_carteira, lacuna_q1_carteira
		FROM `+tabela)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	celulas := make(map[string]celulaHabitacao)
	for rows.Next() {
		var id string
		var h celulaHabitacao
		if err := rows.Scan(&id, &h.Quintil, &h.LocaisAtivo, &h.RegistrosAtivo, &h.ProximoAtivo, &h.LacunaAtivo,
			&h.LocaisCarteira, &h.RegistrosCarteira, &h.ProximoCarteira, &h.LacunaCarteira); err != nil {
			return nil, err
		}
		celulas[id] = h
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(celulas) == 0 {
		return nil, errors.New("malha vazia")
	}
	return json.Marshal(gin.H{"hexagonos": celulas})
}
