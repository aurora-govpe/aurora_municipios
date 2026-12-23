# aurora_municipios

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24279684.svg)](https://doi.org/10.5281/zenodo.24279684)
[![Release](https://img.shields.io/github/v/release/aurora-govpe/aurora_municipios)](https://github.com/aurora-govpe/aurora_municipios/releases/latest)
[![Go](https://img.shields.io/github/go-mod/go-version/aurora-govpe/aurora_municipios)](go.mod)
[![Citation](https://img.shields.io/badge/cite-CITATION.cff-blue)](CITATION.cff)

Backend moderno de alta performance em **Go** para a plataforma **Aurora Municípios**, utilizando motor analítico **DuckDB** em memória (para consultas rápidas em Parquet) e **SQLite** (para cache, auditoria e usuários).

## 1. Arquitetura

- **Servidor HTTP**: Go com framework `gin` e compressão GZIP nativa.
- **Habitação em Programas e Mapas** usa `GET /api/habitacao/h3?parte=resumo` para indicadores e pontos. A partir do zoom 10, o painel solicita `?parte=hexagonos` e a malha de renda. A chamada sem parâmetros continua disponível para obter os dados tabulares completos.
- **Motor Analítico**: `DuckDB` integrado lendo diretamente os arquivos Parquet de `data/parquet/`.
- **Persistência de Sistema**: `aurora_system.sqlite` para cache de IA e auditoria.
- **Frontend**: Servido estaticamente pelo Go a partir do diretório `www/`.
- **Armazenamento de Dados**: Desacoplado do repositório:
  - **Local (Windows)**: Directory Junction `data/` apontando para `C:\dados\aurora`.
  - **Produção (Docker)**: Montado como volume externo em `/app/data`.

## 2. Como Executar Localmente

### Pré-requisitos
- Go 1.21+ (com CGO habilitado para DuckDB)
- Dados presentes em `C:\dados\aurora` (conectados via Junction `data/`)

### Execução
```bash
go run main.go
```
O servidor inicializará o DuckDB em RAM e estará disponível em:
👉 `http://localhost:8000`

## 3. Build e Execução com Docker

### Construir a Imagem
```bash
docker build -t hugoavmedeiros/aurora_municipios-api:latest .
```

### Executar com Volume de Dados
- **No Windows**:
  ```bash
  docker run --rm -d -p 8000:8000 -v C:\dados\aurora:/app/data --name aurora_municipios hugoavmedeiros/aurora_municipios-api:latest
  ```
- **No Servidor Linux (Produção)**:
  ```bash
  docker run --rm -d -p 8000:8000 -v /srv/dados/aurora:/app/data --name aurora_municipios hugoavmedeiros/aurora_municipios-api:latest
  ```

## 4. Estrutura do Repositório

```text
aurora_municipios/
├── main.go            # Entry point do servidor Go e registro de rotas
├── go.mod / go.sum    # Módulos e dependências Go
├── handlers/          # Controladores HTTP e lógica analítica DuckDB/SQLite
│   ├── base.go                    # Inicialização do DuckDB e índices em RAM
│   ├── ficha.go                   # Endpoints da Ficha Municipal
│   ├── regioes.go                 # Endpoints das Regiões e recortes territoriais
│   ├── redes.go                   # Endpoints do estudo Pernambuco em Rede
│   ├── economia_regional.go       # Endpoints de QL, HHI e Shift-Share regional
│   ├── gastos_estaduais.go        # Endpoints de Gastos Estaduais (e-Fisco)
│   ├── conteudo.go                # Endpoints dinâmicos de NTs e equipe (Sobre)
│   ├── ufs.go                     # Endpoints de Benchmarking entre Estados
│   ├── aguas.go                   # Endpoints e mapas da Compesa e Adutoras
│   └── aurora.go                  # Integração com assistente inteligente
├── templates/                     # Templates HTML (base.html como shell SPA)
├── www/                           # Frontend estático (CSS, JS modular, assets)
├── data/              # Junction para C:\dados\aurora (ignorado no Git)
└── Dockerfile         # Multi-stage build otimizado para produção
```

## 5. Nota Metodológica — Gastos Estaduais e Regionalização

O módulo **Gastos Estaduais** consome as bases geradas pelo ETL `etl_execucao_regionalizada.R` (`efisco_liquidacao_convenios.parquet`, `efisco_dim_credor_convenios.parquet` e `efisco_bridge_convenio_credor.parquet`), separando duas óticas complementares sobre a despesa liquidada do Executivo Estadual: **Local da Execução/Repasse** e **Sede do Estabelecimento (CNPJ)**. A documentação técnica canônica das regras de regionalização do ETL é mantida em fonte única no repositório `aurora-etl` e referenciada localmente em `.antigravity/knowledge/aurora-etl_contexto_execucao_regionalizada.md`.

### Recorte da Base
- Considera liquidações do e-Fisco (`valor_liquido_le_2`) nos **Grupos de Despesa 3, 4 e 5** e **Modalidades 40, 41, 50, 70 (incl. 71) e 90**.
- Exclui despesas de pessoal/encargos, juros, amortização e reserva de contingência (Grupos 1, 2, 6 e 9), Unidades Gestoras fora do Poder Executivo Estadual e encargos gerais (`ALEPE`, `TJPE`, `DPPE`, `TCE`/`TCE-PE`/`TCPE`, `MPPE`, `FUNAFIN`, `ENCARGOS-SAD`, `ENCARGOS-SARE`, `ENCARGOS-SEFAZ`), registros de diárias/folha e pagamentos da modalidade `90` efetuados a entes municipais (ex.: recolhimento de tributos municipais).

### Critérios de Regionalização Territorial (`is_regionalizado = 1`)
- **Transferências (Mod. `40, 41, 50, 70`):** atribuídas ao município sede do CNPJ recebedor (prefeituras, fundos, entidades sem fins lucrativos e consórcios) — critério `"Transferência"`.
- **Hospitais Estaduais (Mod. `90`):** unidades de referência alocadas ao município onde o equipamento presta o serviço (`HAM`, `HBL`, `HGV`, `HOF`, `HR` em Recife `2611606`; `HRA` em Caruaru `2604106`) — critério `"UG Hospitalar"`.
- **De-Para Ação/Credor (Mod. `90`):** despesas do Hospital do Tricentenário (raiz CNPJ `10583920`) com unidade/município mapeados atribuídas ao hospital/UPA de execução real — critério `"De-Para Ação/Credor"`.
- **Mães de Pernambuco (Ação `4731-2335`, Mod. `90`):** rateado proporcionalmente entre os municípios pelos pagamentos anuais às beneficiárias do programa — critério `"Rateio Mães PE"`.
- **Transporte Metropolitano — UG CTM (Mod. `90`):** rateado entre os 15 municípios atendidos (14 da RMR + Paudalho) a partir da matriz Origem–Destino do VEM, ponderando `jornadas_dia` por tipo de dia (`dia útil × 21`, `sábado × 4`, `domingo/feriado × 5`) com alocação 50% origem e 50% destino (100% no município em viagens intramunicipais) — critério `"Rateio O-D CTM"`.
- **Chapéu de Palha (Ação `4094-0348`, Mod. `90`):** rateado proporcionalmente entre os 82 municípios atendidos pelo programa (2020–2026) — critério `"Rateio Chapéu de Palha"`.
- **DER-PE / Rodovias (Mod. `90`, 2020–2026):** despesas rodoviárias rateadas proporcionalmente por km/município (Mulungu `rodovias.rds` + `tabela_pe_na_estrada.parquet` × malha municipal EPSG:5880) — critérios `"Rateio DER (PE na Estrada km)"`, `"Rateio DER (PE na Estrada igual)"`, `"Rateio DER (Rodovia km)"` e `"Rateio DER (DRO km)"`.
- **Qualificação de Credores Genéricos (`^PF`) via Ordens Bancárias (2023–2026):** registros originalmente lançados sob credores genéricos na liquidação são desdobrados em CNPJs e CPFs reais a partir das Ordens Bancárias (`ordembancaria_com_dh_2023..2026.csv`), preservando `valor_liquido_le_2` (tolerância `< R$ 0,01`). Na educação (`SEE`, mod. `40`, ações `4529-*`), o código `PF88888280` é substituído pelas prefeituras reais; pessoas físicas (`CPF_11`) permanecem sem UF/município (a BrasilAPI consulta apenas CNPJs de 14 dígitos).
- **Despesas Não Regionalizadas (`is_regionalizado = 0`):** demais despesas da modalidade `90` (contratos centralizados sem chave territorial) não entram nos mapas e totais municipais para evitar concentração artificial na sede administrativa dos fornecedores — critério `"Sede CNPJ (não regionalizado)"`.

### Ótica Econômica (`origem_estabelecimento`)
- Preserva sempre o município e a UF do CNPJ faturador (`cod_ibge_credor`, `municipio_credor`, `uf_credor`, matriz ou filial via BrasilAPI), classificando em `"PE"`, `"Fora de PE"` e `"Não identificado"` (CPFs ou CNPJs sem retorno cadastral).

## 6. Como citar

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24279684.svg)](https://doi.org/10.5281/zenodo.24279684)

> Leite, A., Wasiliew, M., Vasconcelos, H., Amorim, C., Bezerra, D., Nascimento Barreto, J., & Cunha Albuquerque, C. M. da. *aurora_municipios: backend da plataforma Aurora Municípios*. Zenodo. https://doi.org/10.5281/zenodo.24279684

Os dados de citação estão em [`CITATION.cff`](CITATION.cff); no GitHub, use o
botão "Cite this repository". O DOI acima aponta sempre para a versão mais
recente arquivada no Zenodo; cada release tem também um DOI próprio.
