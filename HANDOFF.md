## Onde paramos

- Branch `main` sincronizada com `origin/main` (inclui merge da reestruturação setorial `993cec6..4670e90`, além de Economia Regional, Habitação H3, Gastos Estaduais e NTs/Relatórios).
- Backend (`handlers/base.go`) já carrega os 7 novos Parquets setoriais em RAM no DuckDB (`v_agricultura_pam`, `v_agricultura_lspa`, `v_pam_agricultura`, `v_ppm_pecuaria`, `v_ppm_aquicultura`, `v_credito_rural`, `v_pim_industrial`).
- Fichas Municipais reestruturadas em seções independentes (`#sec_servicos`, `#sec_industria` com card único estadual PIM-PF, `#sec_agricultura_estiagem` com PAM/PPM/Aquicultura/SICOR/LSPA e `#sec_indicadores_economicos` enxugada).
- Artefatos de governança destilados: `CHANGELOG.md`, `AGENTS.md` (regra de branch antes de `main`), `.antigravity/knowledge/aurora_municipios_contexto_backend.md` e `aurora_municipios_contexto_ui_ux.md` atualizados.

## Próximos passos exatos

1. [ ] Enviar para `data/parquet/` no volume do servidor os 7 novos arquivos Parquet (`pam_municipios_pe_historico`, `lspa_pernambuco_serie_mensal`, `pam_agricultura`, `ppm_pecuaria`, `ppm_aquicultura`, `credito_rural_sicor`, `pim_producao_industrial`) e atualizar `data/json/metadados_indicadores_mun.json`.
2. [ ] Fazer `git pull origin main` e reiniciar/recompilar o container Docker (`hugoavmedeiros/aurora_municipios-api:latest`) para recarregar as views DuckDB em RAM (incluindo `v_efisco_bridge`/`v_efisco_dim_credor` e as 7 bases setoriais).
3. [ ] No ambiente Docker Linux, rodar `go test -v ./handlers -run TestEconomiaRegionalOrientacoesTodasRDs` para validar as 12 RDs.
4. [ ] Validar no servidor atualizado: seções **Serviços**, **Indústria** e **Agropecuária** nas Fichas Municipais, troca de municípios, **Economia RD** / **Comparativo Regional** em Regiões, hexágonos H3 (`zoom >= 10`) e leitor em tela cheia de NTs/Relatórios.
5. [ ] Definir e implementar a regra de filtro temporal para **Convênios** e **Iniciativas** nas Fichas Municipais (`df_iniciativas.parquet` sem coluna `ano`).

## Bloqueios / validações pendentes

- Sandbox do Windows bloqueia comandos de terminal neste ambiente (`CreateProcessSecurityEnvironment: The filename or extension is too long`); `go vet ./...` e `node --check` pendentes fora do sandbox ou no Docker.
- `go test` local no Windows falha no link CGO de `libduckdb.a` via MinGW; executar testes no container Linux.
- Rebuild da imagem Docker, envio dos dados para `/app/data` e hard refresh (`Ctrl+F5`) no navegador pendentes.

## Prompt inicial da próxima sessão

> Leia `AGENTS.md` e `HANDOFF.md`. Trabalhando em uma nova branch antes de qualquer merge para `main`, valide o envio dos 7 Parquets setoriais e `metadados_indicadores_mun.json` no servidor, rode `TestEconomiaRegionalOrientacoesTodasRDs` no Docker Linux e avance no filtro temporal de Convênios/Iniciativas nas Fichas Municipais. Ao final, valide com `go vet ./...` e `node --check` e atualize `CHANGELOG.md`.
