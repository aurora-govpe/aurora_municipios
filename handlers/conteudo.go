package handlers

import (
	"bytes"
	"encoding/csv"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
)

type NTCatalogoItem struct {
	Arquivo       string   `json:"arquivo"`
	Codigo        string   `json:"codigo"`
	Titulo        string   `json:"titulo"`
	Categoria     string   `json:"categoria"`
	PalavrasChave []string `json:"palavras_chave"`
	Preview       string   `json:"preview"`
	Icone         string   `json:"icone"`
	Cor           string   `json:"cor"`
	Ordem         int      `json:"ordem"`
	Tipo          string   `json:"tipo"`
	EixoMatriz    string   `json:"eixo_matriz"`
	NTsMatrizCods string   `json:"nts_matriz_cods"`
	StatusMatriz  string   `json:"status_matriz"`
	Responsavel   string   `json:"responsavel"`
	Observacoes   string   `json:"observacoes"`
}

type SobreMembro struct {
	Nome     string `json:"nome"`
	Cargo    string `json:"cargo"`
	Email    string `json:"email"`
	Foto     string `json:"foto"`
	CorBorda string `json:"cor_borda"`
	Ordem    int    `json:"ordem"`
}

func resolverSubdirDados(subdir string) string {
	var candidatos []string
	if envDir := strings.TrimSpace(os.Getenv("AURORA_DATA_DIR")); envDir != "" {
		candidatos = append(candidatos, filepath.Join(envDir, subdir))
	}
	candidatos = append(candidatos,
		filepath.Join("data", subdir),
		filepath.Join("..", "data", subdir),
		filepath.Join("app_aurora_municipios", "data", subdir),
	)
	for _, c := range candidatos {
		if info, err := os.Stat(c); err == nil && info.IsDir() {
			return c
		}
	}
	return filepath.Join("data", subdir)
}

func lerCSVRegistros(caminho string) ([]map[string]string, error) {
	raw, err := os.ReadFile(caminho)
	if err != nil {
		return nil, err
	}
	raw = bytes.TrimPrefix(raw, []byte{0xEF, 0xBB, 0xBF})

	// Detecta delimitador (; usado pelo Excel pt-BR ou ,)
	delim := ','
	firstLine := string(bytes.SplitN(raw, []byte("\n"), 2)[0])
	if strings.Count(firstLine, ";") >= strings.Count(firstLine, ",") {
		delim = ';'
	}

	r := csv.NewReader(bytes.NewReader(raw))
	r.Comma = delim
	r.LazyQuotes = true
	r.FieldsPerRecord = -1

	headers, err := r.Read()
	if err != nil {
		return nil, err
	}
	for i := range headers {
		headers[i] = strings.ToLower(strings.TrimSpace(headers[i]))
	}

	var rows []map[string]string
	for {
		rec, err := r.Read()
		if err == io.EOF {
			break
		}
		if err != nil || len(rec) == 0 {
			continue
		}
		m := make(map[string]string, len(headers))
		for i, h := range headers {
			if i < len(rec) {
				m[h] = strings.TrimSpace(rec[i])
			}
		}
		rows = append(rows, m)
	}
	return rows, nil
}

func isAtivoRegistro(val string) bool {
	v := strings.ToLower(strings.TrimSpace(val))
	return v == "" || v == "sim" || v == "true" || v == "1" || v == "s"
}

var orgaosPermitidosNTs = map[string]bool{
	"PALÁCIO":                        true,
	"PALACIO":                        true,
	"PALÁCIO DO CAMPO DAS PRINCESAS": true,
	"PALACIO DO CAMPO DAS PRINCESAS": true,
	"SAESPRI":                        true,
	"SEPLAG":                         true,
}

func normalizarOrgaoSetor(setorCompleto string) string {
	replacer := strings.NewReplacer("–", "-", "—", "-")
	setorNorm := strings.TrimSpace(replacer.Replace(setorCompleto))
	if setorNorm == "" || setorNorm == "-" {
		return ""
	}
	orgao := strings.ToUpper(strings.TrimSpace(strings.Split(setorNorm, "-")[0]))
	if orgao == "" || orgao == "NÃO INFORMADO" || orgao == "NAO INFORMADO" {
		return ""
	}
	return orgao
}

// podeVerNTs restringe a aba NTs e suas APIs aos setores PALÁCIO, SAESPRI e SEPLAG.
// Fail-closed: header ausente, vazio ou não reconhecido retorna false.
func podeVerNTs(c *gin.Context) bool {
	orgao := normalizarOrgaoSetor(c.GetHeader("X-Ruscker-User-Setor"))
	return orgaosPermitidosNTs[orgao]
}

// GetWhoAmI expõe a identidade básica do usuário propagada pelo proxy Ruscker.
func GetWhoAmI(c *gin.Context) {
	usuario := strings.TrimSpace(c.GetHeader("X-Sp-Userid"))
	setor := strings.TrimSpace(c.GetHeader("X-Ruscker-User-Setor"))
	grupos := strings.TrimSpace(c.GetHeader("X-Sp-Usergroups"))
	c.JSON(http.StatusOK, gin.H{
		"usuario":      usuario,
		"setor":        setor,
		"grupos":       grupos,
		"pode_ver_nts": podeVerNTs(c),
	})
}

// GetNTsCatalogo lista todas as Notas Técnicas a partir de data/NTs/nts_catalogo.csv e arquivos NT*.html na pasta.
func GetNTsCatalogo(c *gin.Context) {
	if !podeVerNTs(c) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Acesso restrito aos setores PALÁCIO, SAESPRI e SEPLAG."})
		return
	}
	dir := resolverSubdirDados("NTs")
	var itens []NTCatalogoItem
	vistos := make(map[string]bool)

	if registros, err := lerCSVRegistros(filepath.Join(dir, "nts_catalogo.csv")); err == nil {
		for idx, r := range registros {
			arq := filepath.Base(strings.TrimSpace(r["arquivo"]))
			if arq == "" || arq == "." || !isAtivoRegistro(r["ativo"]) {
				continue
			}
			// Confirma existência do HTML na pasta
			if _, errStat := os.Stat(filepath.Join(dir, arq)); errStat != nil {
				continue
			}
			ordem, errOrd := strconv.Atoi(r["ordem"])
			if errOrd != nil || ordem <= 0 {
				ordem = idx + 1
			}
			var kws []string
			for _, kw := range strings.Split(r["palavras_chave"], ",") {
				k := strings.TrimSpace(kw)
				if k != "" {
					kws = append(kws, k)
				}
			}
			icone := r["icone"]
			if icone == "" {
				icone = "icon-nav-notas-tecnicas"
			}
			cor := r["cor"]
			if cor == "" {
				cor = "orange"
			}
			tipo := strings.ToLower(strings.TrimSpace(r["tipo"]))
			if tipo == "" {
				upperArq := strings.ToUpper(arq)
				if strings.HasPrefix(upperArq, "REL") {
					tipo = "relatorio"
				} else if strings.HasPrefix(upperArq, "NT-AH") {
					tipo = "ad_hoc"
				} else {
					tipo = "regular"
				}
			}
			itens = append(itens, NTCatalogoItem{
				Arquivo:       arq,
				Codigo:        r["codigo"],
				Titulo:        r["titulo"],
				Categoria:     r["categoria"],
				PalavrasChave: kws,
				Preview:       r["preview"],
				Icone:         icone,
				Cor:           cor,
				Ordem:         ordem,
				Tipo:          tipo,
				EixoMatriz:    strings.TrimSpace(r["eixo_matriz"]),
				NTsMatrizCods: strings.TrimSpace(r["nts_matriz_cods"]),
				StatusMatriz:  strings.TrimSpace(r["status_matriz"]),
				Responsavel:   strings.TrimSpace(r["responsavel"]),
				Observacoes:   strings.TrimSpace(r["observacoes"]),
			})
			vistos[arq] = true
		}
	}

	// Descoberta automática de novos arquivos NT*.html ou REL*.html ainda não cadastrados no CSV
	if entries, err := os.ReadDir(dir); err == nil {
		for _, ent := range entries {
			if ent.IsDir() {
				continue
			}
			name := ent.Name()
			upperName := strings.ToUpper(name)
			isNT := strings.HasPrefix(upperName, "NT")
			isREL := strings.HasPrefix(upperName, "REL")
			if (!isNT && !isREL) || !strings.HasSuffix(strings.ToLower(name), ".html") {
				continue
			}
			if vistos[name] {
				continue
			}
			titulo := strings.TrimSuffix(name, filepath.Ext(name))
			titulo = strings.ReplaceAll(titulo, "_", " ")
			categoria := "Publicações Técnicas"
			kws := []string{"Nota Técnica", "Pernambuco"}
			preview := "Nota Técnica oficial disponibilizada no repositório Aurora."
			if isREL {
				categoria = "Relatórios Estratégicos"
				kws = []string{"Relatório", "Pernambuco"}
				preview = "Relatório estratégico oficial disponibilizado no repositório Aurora."
			}
			tipoAuto := "regular"
			if isREL {
				tipoAuto = "relatorio"
			} else if strings.HasPrefix(upperName, "NT-AH") {
				tipoAuto = "ad_hoc"
			}
			itens = append(itens, NTCatalogoItem{
				Arquivo:       name,
				Codigo:        strings.Split(name, "_")[0],
				Titulo:        titulo,
				Categoria:     categoria,
				PalavrasChave: kws,
				Preview:       preview,
				Icone:         "icon-nav-notas-tecnicas",
				Cor:           "slate",
				Ordem:         len(itens) + 100,
				Tipo:          tipoAuto,
			})
		}
	}

	sort.Slice(itens, func(i, j int) bool {
		if itens[i].Ordem != itens[j].Ordem {
			return itens[i].Ordem < itens[j].Ordem
		}
		return itens[i].Arquivo < itens[j].Arquivo
	})

	var pubRegulares, pubAdHoc, pubRelatorios int
	for _, it := range itens {
		switch it.Tipo {
		case "ad_hoc":
			pubAdHoc++
		case "relatorio":
			pubRelatorios++
		default:
			pubRegulares++
		}
	}

	type NTEixoResumo struct {
		Eixo             string   `json:"eixo"`
		EixoNome         string   `json:"eixo_nome"`
		TemasTotal       int      `json:"temas_total"`
		TemasRespondidos int      `json:"temas_respondidos"`
		TemasRestritos   int      `json:"temas_restritos"`
		StatusEixo       string   `json:"status_eixo"`
		Responsaveis     []string `json:"responsaveis"`
		Observacoes      []string `json:"observacoes"`
	}
	type NTTemaItem struct {
		Eixo            string `json:"eixo"`
		EixoNome        string `json:"eixo_nome"`
		IDPonto         string `json:"id_ponto"`
		Tema            string `json:"tema"`
		CodigoNT        string `json:"codigo_nt"`
		Responsavel     string `json:"responsavel"`
		Status          string `json:"status"`
		Respondido      bool   `json:"respondido"`
		PublicadaAurora string `json:"publicada_aurora"`
		Observacao      string `json:"observacao"`
	}

	eixoMap := make(map[string]*NTEixoResumo)
	eixoRespSeen := make(map[string]map[string]bool)
	eixoObsSeen := make(map[string]map[string]bool)
	temas := make([]NTTemaItem, 0, 100)
	var temasTotal, temasRespondidos, temasRestritos int

	if matrizRows, errM := lerCSVRegistros(filepath.Join(dir, "nts_matriz_seminario.csv")); errM == nil {
		for _, r := range matrizRows {
			eixo := strings.TrimSpace(r["eixo"])
			tema := strings.TrimSpace(r["tema"])
			if eixo == "" || tema == "" {
				continue
			}
			eixoNome := strings.TrimSpace(r["eixo_nome"])
			resp := strings.TrimSpace(r["responsavel"])
			obs := strings.TrimSpace(r["observacao"])
			st := strings.TrimSpace(r["status"])
			pub := strings.ToLower(strings.TrimSpace(r["publicada_aurora"]))
			respondido := strings.Contains(strings.ToLower(st), "conclu")
			isRestrito := respondido && (pub == "nao" || pub == "não")

			temasTotal++
			if respondido {
				temasRespondidos++
				if isRestrito {
					temasRestritos++
				}
			}

			temas = append(temas, NTTemaItem{
				Eixo:            eixo,
				EixoNome:        eixoNome,
				IDPonto:         strings.TrimSpace(r["id_ponto"]),
				Tema:            tema,
				CodigoNT:        strings.TrimSpace(r["codigo_nt"]),
				Responsavel:     resp,
				Status:          st,
				Respondido:      respondido,
				PublicadaAurora: pub,
				Observacao:      obs,
			})

			ex, ok := eixoMap[eixo]
			if !ok {
				ex = &NTEixoResumo{
					Eixo:         eixo,
					EixoNome:     eixoNome,
					Responsaveis: []string{},
					Observacoes:  []string{},
				}
				eixoMap[eixo] = ex
				eixoRespSeen[eixo] = make(map[string]bool)
				eixoObsSeen[eixo] = make(map[string]bool)
			}
			ex.TemasTotal++
			if respondido {
				ex.TemasRespondidos++
				if isRestrito {
					ex.TemasRestritos++
				}
			}
			if resp != "" && !eixoRespSeen[eixo][resp] {
				eixoRespSeen[eixo][resp] = true
				ex.Responsaveis = append(ex.Responsaveis, resp)
			}
			if obs != "" && !strings.EqualFold(obs, "NT disponível no Aurora") && !eixoObsSeen[eixo][obs] {
				eixoObsSeen[eixo][obs] = true
				ex.Observacoes = append(ex.Observacoes, obs)
			}
		}
	}

	eixos := make([]NTEixoResumo, 0, len(eixoMap))
	var eixosConcluidos, eixosParciais, eixosEmAberto int
	for _, ex := range eixoMap {
		switch {
		case ex.TemasTotal > 0 && ex.TemasRespondidos == ex.TemasTotal:
			ex.StatusEixo = "Concluído"
			eixosConcluidos++
		case ex.TemasRespondidos > 0:
			ex.StatusEixo = "Parcial"
			eixosParciais++
		default:
			ex.StatusEixo = "Em aberto"
			eixosEmAberto++
		}
		sort.Strings(ex.Responsaveis)
		eixos = append(eixos, *ex)
	}
	sort.Slice(eixos, func(i, j int) bool {
		return eixos[i].Eixo < eixos[j].Eixo
	})
	sort.Slice(temas, func(i, j int) bool {
		return temas[i].IDPonto < temas[j].IDPonto
	})

	c.JSON(http.StatusOK, gin.H{
		"total": len(itens),
		"nts":   itens,
		"resumo": gin.H{
			"publicacoes_aurora":    len(itens),
			"nts_regulares":         pubRegulares,
			"nts_ad_hoc":            pubAdHoc,
			"relatorios":            pubRelatorios,
			"matriz_eixos":          len(eixos),
			"eixos_concluidos":      eixosConcluidos,
			"eixos_parciais":        eixosParciais,
			"eixos_em_aberto":       eixosEmAberto,
			"temas_total":           temasTotal,
			"temas_respondidos":     temasRespondidos,
			"temas_nao_respondidos": temasTotal - temasRespondidos,
			"temas_restritos":       temasRestritos,
		},
		"eixos": eixos,
		"temas": temas,
	})
}

// Versões anteriores do compilador gravaram quebras literais em três
// strings de compartilhamento. Corrige apenas essas sequências na resposta.
var escapesCompartilhamentoNT = strings.NewReplacer(
	"figTitle + '*\r\n' + docTitle", `figTitle + '*\n' + docTitle`,
	"figTitle + '*\n' + docTitle", `figTitle + '*\n' + docTitle`,
	"text + '\r\n' + window.location.href", `text + '\n' + window.location.href`,
	"text + '\n' + window.location.href", `text + '\n' + window.location.href`,
	"docTitle + '*\r\nPlataforma Aurora • SEPLAG-PE\r\n'", `docTitle + '*\nPlataforma Aurora • SEPLAG-PE\n'`,
	"docTitle + '*\nPlataforma Aurora • SEPLAG-PE\n'", `docTitle + '*\nPlataforma Aurora • SEPLAG-PE\n'`,
)

// GetNTArquivo atende o leitor e os links diretos das publicações.
func GetNTArquivo(c *gin.Context) {
	if !podeVerNTs(c) {
		c.JSON(http.StatusForbidden, gin.H{"error": "Acesso restrito aos setores PALÁCIO, SAESPRI e SEPLAG."})
		return
	}
	arquivo := filepath.Base(strings.TrimSpace(c.Param("arquivo")))
	if arquivo == "" || arquivo == "." || strings.Contains(arquivo, "..") || !strings.HasSuffix(strings.ToLower(arquivo), ".html") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Arquivo de Nota Técnica inválido"})
		return
	}

	dir := resolverSubdirDados("NTs")
	caminho := filepath.Join(dir, arquivo)
	if info, err := os.Stat(caminho); err == nil {
		c.Header("Cache-Control", "no-cache, must-revalidate")
		html, err := os.ReadFile(caminho)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Não foi possível abrir a publicação"})
			return
		}
		conteudo := escapesCompartilhamentoNT.Replace(string(html))
		http.ServeContent(c.Writer, c.Request, arquivo, info.ModTime(), strings.NewReader(conteudo))
		return
	}

	// Fallback para www/nts caso exista legado estático
	fallback := filepath.Join("www", "nts", arquivo)
	if _, err := os.Stat(fallback); err == nil {
		c.File(fallback)
		return
	}

	c.JSON(http.StatusNotFound, gin.H{"error": "Nota Técnica não encontrada"})
}

// GetSobreEquipe retorna a lista dinâmica de integrantes da aba Sobre a partir de data/sobre/sobre_equipe.csv.
func GetSobreEquipe(c *gin.Context) {
	dir := resolverSubdirDados("sobre")
	var equipe []SobreMembro

	if registros, err := lerCSVRegistros(filepath.Join(dir, "sobre_equipe.csv")); err == nil {
		for idx, r := range registros {
			nome := strings.TrimSpace(r["nome"])
			if nome == "" || !isAtivoRegistro(r["ativo"]) {
				continue
			}
			ordem, errOrd := strconv.Atoi(r["ordem"])
			if errOrd != nil || ordem <= 0 {
				ordem = idx + 1
			}
			cor := strings.ToLower(strings.TrimSpace(r["cor_borda"]))
			if cor == "" {
				cor = "azul"
			}
			foto := strings.TrimSpace(r["foto"])
			if foto == "" {
				foto = "fotos/user_default.png"
			}
			equipe = append(equipe, SobreMembro{
				Nome:     nome,
				Cargo:    strings.TrimSpace(r["cargo"]),
				Email:    strings.TrimSpace(r["email"]),
				Foto:     foto,
				CorBorda: cor,
				Ordem:    ordem,
			})
		}
	}

	sort.Slice(equipe, func(i, j int) bool {
		if equipe[i].Ordem != equipe[j].Ordem {
			return equipe[i].Ordem < equipe[j].Ordem
		}
		return equipe[i].Nome < equipe[j].Nome
	})

	c.JSON(http.StatusOK, gin.H{
		"total":  len(equipe),
		"equipe": equipe,
	})
}
