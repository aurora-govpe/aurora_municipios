## Onde paramos

- Branch `main` sincronizada com `origin/main` após o merge de `codex/aurora-inicio-p0`.
- **Economia Regional por RD & Diagnóstico Dinâmico** integrados: 4 Parquets (`df_base_rd_setor`, `df_ql_rd`, `df_hhi_rd`, `df_shift_share_rd`) + `df_indicadores_complementares_rd.parquet` (`v_eco_complementares_rd`) + `perfis_estruturais_12_rds.json` e `templates_diagnostico_dinamico.json` gerando `"orientacoes"` (Blocos A e B) em `#eco_bloco_orientacoes`; incluídos carga programática em Regiões (`/api/regioes/resumo`), 11 indicadores em Metadados, subaba **Comparativo Regional** (até 3 RDs), bloco contextual em Municípios e modo **Economia RD** em Mapas.
- **Habitação H3**, **Fichas Municipais** (`#ficha_kpi_*`, `window._fichaReqSeq`, `MAX(ano)` em emendas) e **NTs/Relatórios** (`REL*.html` + tela cheia) consolidados na `main`.

## Próximos passos exatos

1. [ ] No ambiente Docker Linux (`hugoavmedeiros/aurora_municipios-api:latest`), rodar `go test -v ./handlers -run TestEconomiaRegionalOrientacoesTodasRDs` para validar as 12 RDs (`ano = 2025` e `2018`, `PE`/`BR`, `massa_critica` on/off).
2. [ ] Definir e implementar a regra de filtro temporal para **Convênios** e **Iniciativas** nas Fichas Municipais (hoje `df_iniciativas.parquet` tem `data_de_inicio`/`data_de_termino`, sem coluna `ano`).
3. [ ] Validar no servidor atualizado: troca de municípios em Fichas, subaba **Comparativo Regional** e **Diagnóstico Dinâmico** em Regiões, **Economia RD** em Mapas, hexágonos H3 (`zoom >= 10`) e leitor em tela cheia de NTs/Relatórios.

## Bloqueios / validações pendentes

- `go vet ./...` e `node --check` validados; `go test` local no Windows falha no link CGO de `libduckdb.a` via MinGW GCC 16.1.0 (`__emutls_v._ZSt11__once_call`).
- Rebuild da imagem Docker e hard refresh (`Ctrl+F5`) no navegador pendentes para validação visual em execução.

## Prompt inicial da próxima sessão

> Leia `AGENTS.md` e `HANDOFF.md`. Valide `TestEconomiaRegionalOrientacoesTodasRDs` no ambiente Docker Linux e revise o filtro temporal de Convênios/Iniciativas nas Fichas Municipais, preservando as restrições de Git/Docker e validação local. Ao final, valide com `go vet ./...` e `node --check` e atualize `CHANGELOG.md`.
