## Onde paramos

- Branch alvo: `main` (comandos de merge/push de `feat/aurora-icons-logos` → `main` e Docker Hub `hugoavmedeiros/aurora_municipios-api:latest` entregues nesta sessão).
- **NTs concluídas:** restrição de acesso por setor (`X-Ruscker-User-Setor` / `GET /whoami` fail-closed para `PALÁCIO`, `SAESPRI` e `SEPLAG`, HTTP `403` em `/nts/*`), migração dos 21 ícones legados `fa-*` de `data/NTs/nts_catalogo.csv` para `icon-*` do sprite SVG (+ fallback `"icon-nav-notas-tecnicas"` em `handlers/conteudo.go`) e exportação em PDF A4 paisagem do painel de controle (`Exportar Controle (PDF)`, `PDF Eixos`, `PDF Temas` via `window.exportarControleNTsPDF`).
- **Artefatos destilados:** `CHANGELOG.md`, `aurora_municipios_contexto_backend.md`, `aurora_municipios_contexto_ui_ux.md` e `HANDOFF.md` atualizados.

## Próximos passos exatos

1. [ ] Confirmar no servidor/Docker que o volume `/app/data/NTs/nts_catalogo.csv` recebeu a versão atualizada com ícones `icon-*` (já que `data/` é ignorado pelo Git).
2. [ ] Validar em produção (`Ctrl+F5`): ícones visíveis nos 21 cards de NTs, botões de exportação PDF (`completo`, `eixos`, `temas`) e ocultação/bloqueio da aba **NTs** para setores fora de `PALÁCIO`/`SAESPRI`/`SEPLAG`.
3. [ ] Conferir os 7 Parquets setoriais em `data/parquet/` e rodar `TestEconomiaRegionalOrientacoesTodasRDs` no container Linux.
4. [ ] Avançar na migração visual/template do `aurora_fiscal` usando o sprite SVG (161 ícones) do `aurora_municipios`.

## Bloqueios / validações pendentes

- Sandbox local deste ambiente falhou com `CreateProcessSecurityEnvironment: The filename or extension is too long.`; rodar localmente `go vet ./...` e `node --check www/js/app.js` caso não tenha sido executado antes do build Docker.
- `go test` local no Windows falha no link CGO de `libduckdb.a` via MinGW; executar testes no container Linux.
- Sem proxy Ruscker em `localhost:8000`, `/api/whoami` retorna `pode_ver_nts: false` (comportamento fail-closed esperado).

## Prompt inicial da próxima sessão

> Leia `AGENTS.md` e `HANDOFF.md`. Valide no ambiente servido a entrega de NTs (ícones SVG em `data/NTs/nts_catalogo.csv`, exportação PDF A4 paisagem e bloqueio por setor `X-Ruscker-User-Setor`), mantendo o fail-closed e a fronteira de `data/` como junction. Ao final, valide com `go vet ./...` e `node --check` e atualize `CHANGELOG.md`.
