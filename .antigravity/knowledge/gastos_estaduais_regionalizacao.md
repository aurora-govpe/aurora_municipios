# Gastos Estaduais — Contrato de Dados e Regras de Regionalização

> **Origem:** ETL `etl_execucao_regionalizada.R` (repositório `aurora-etl`), gerando `efisco_liquidacao_convenios.parquet`, `efisco_dim_credor_convenios.parquet` e `efisco_bridge_convenio_credor.parquet`.
>
> **Fonte única da verdade (ETL):** As regras completas de extração, filtros e regionalização estão mantidas no repositório `aurora-etl` e integradas aqui via hardlink em [aurora-etl_contexto_execucao_regionalizada.md](file:///c:/Users/hugo.vasconcelos/Documents/projetos/aurora/aurora_municipios/.antigravity/knowledge/aurora-etl_contexto_execucao_regionalizada.md). Não duplicar a documentação técnica do ETL neste arquivo.

## 1. Contrato de Dados (`efisco_bridge_convenio_credor.parquet`)

A tabela bridge (`v_efisco_bridge`) entrega duas óticas complementares sobre a despesa liquidada do Executivo Estadual — **Local da Execução/Repasse** e **Sede do Estabelecimento (CNPJ)** — além de flags explícitas para evitar distorções em mapas municipais e duplicação N:N:

- **Chaves e valores:** `chave_convenio`, `ano`, `modalidade_despesa_cod` (`40, 41, 50, 70, 90`), `id_credor`, `nu_documento_credor`, `is_credor_municipal`, `valor_liquido_le_2`.
- **Ótica territorial (Execução/Repasse):**
  - `is_regionalizado` (`1` ou `0`):
    - `1`: modalidades `40, 41, 50, 70` (com município identificado), UGs hospitalares (`HAM, HBL, HGV, HOF, HR, HRA`), De-Para Ação/Credor (Hospital do Tricentenário), ação `4731-2335` (*Mães de Pernambuco*), UG `CTM` (*Grande Recife / VEM*) e ação `4094-0348` (*Chapéu de Palha*).
    - `0`: demais registros da modalidade `90` (contratos centralizados que têm apenas a sede administrativa do fornecedor).
  - `cod_ibge_municipio_repasse` / `municipio_repasse`: município de destino territorial.
  - `criterio_regionalizacao`: `"Transferência"`, `"UG Hospitalar"`, `"De-Para Ação/Credor"`, `"Rateio Mães PE"`, `"Rateio O-D CTM"`, `"Rateio Chapéu de Palha"` ou `"Sede CNPJ (não regionalizado)"`.
- **Ótica econômica (Sede do Estabelecimento):**
  - `cod_ibge_credor`, `municipio_credor`, `uf_credor`: preservam sempre a sede do CNPJ faturador (matriz ou filial via BrasilAPI), mesmo quando `cod_ibge_municipio_repasse` foi sobrescrito por regra territorial.
  - `origem_estabelecimento`: `"PE"`, `"Fora de PE"` ou `"Não identificado"` (CPFs ou CNPJs sem retorno cadastral).

## 2. Regras de Consumo na Aplicação (`handlers/gastos_estaduais.go`)

- **Mapas, rankings e totais municipais de execução:** filtrar `is_regionalizado = 1` (em PE, `SUBSTR(ibge6_repasse, 1, 2) = '26'`) e agrupar por `ibge6_repasse` / `municipio_repasse`.
- **Total geral da despesa e KPIs econômicos (retenção em PE vs. vazamento interestadual):** consultar a base completa agrupando por `origem_estabelecimento`, `uf_credor_clean`, `municipio_credor` e cruzando com `criterio_regionalizacao` (`/gastos-estaduais/efeito-economico`).
- **Prevenção de duplicação N:N:** totais financeiros, contagens distintas (`COUNT(DISTINCT chave_convenio)`), mapa e efeito econômico consultam `v_efisco_bridge` quando não há filtros exclusivos da analítica (`sg_ugc`, `fonte_agregada`, `fonterecur_cd`).

## 3. Nota Metodológica (Resumo Executivo e Cortes)

- **Recorte da Base:** Liquidações do e-Fisco (`valor_liquido_le_2`) nos Grupos de Despesa `3`, `4` e `5` e Modalidades `40, 41, 50, 70 (incl. 71) e 90`. Exclui Grupos `1`, `2`, `6` e `9`, UGs fora do Executivo Estadual e encargos gerais (`ALEPE`, `TJPE`, `DPPE`, `TCE`/`TCE-PE`/`TCPE`, `MPPE`, `FUNAFIN`, `ENCARGOS-SAD`, `ENCARGOS-SARE`, `ENCARGOS-SEFAZ`), diárias/folha (`DIARIAS DE SERVIDOR`, `PESSOAL RELACIONADO EM FOLHA DE PAGAMENTO`) e modalidade `90` paga a entes municipais (`is_credor_municipal = TRUE`, em geral tributos municipais).
- **Rateios especiais da Mod. 90:**
  - *Hospitais:* `HAM, HBL, HGV, HOF, HR` → Recife (`2611606`); `HRA` → Caruaru (`2604106`).
  - *Mães de Pernambuco (`4731-2335`):* rateio proporcional pelos pagamentos anuais às beneficiárias (`maes_raw.parquet`), preservando 100% do valor liquidado.
  - *Transporte Metropolitano (`CTM`):* rateio entre os 15 municípios atendidos (14 da RMR + Paudalho) pela matriz Origem–Destino do VEM ponderando `jornadas_dia` (`dia útil × 21`, `sábado × 4`, `domingo/feriado × 5`) com alocação 50% origem / 50% destino (100% no município em viagens intramunicipais).
