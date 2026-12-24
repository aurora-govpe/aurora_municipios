## Onde paramos

- Branch atual: `main` (após execução dos comandos de merge/push de `feat/aurora-icons-logos`, que incluiu a migração completa para ícones SVG proprietários/logos/PWA e a restrição de acesso a NTs por setor `X-Ruscker-User-Setor` / `/api/whoami`).
- Font Awesome 6.4.0 (CDN e ~927 ocorrências `fa-*`) e `.material-symbols-outlined` foram **removidos** de `aurora_municipios`; `icones_logos` foi expandido de **105 → 161 ícones** (v0.7.0, sprite recompilado e `preview-completo.html` atualizado).
- `node --check` em todos os 14 arquivos JS e `go vet ./...` passaram sem erros; prompt de migração `html/template` + visual para o `aurora_fiscal` já entregue.

## Próximos passos exatos

1. [ ] Confirmar `docker build` / `docker push` de `hugoavmedeiros/aurora_municipios-api:latest` e reinício do container montando `/app/data`.
2. [ ] Validar no ambiente servido: renderização dos ícones SVG inline (inclusive toggles de chevron, dropdown e KPIs dinâmicos), favicon/manifest PWA, bloqueio de NTs via `/api/whoami` e seções setoriais das Fichas Municipais.
3. [ ] Enviar o prompt preparado ao agente do `aurora_fiscal` para migrar de `www/index.html` (R) para Go `html/template` e adotar o padrão visual + sprite SVG (161 ícones) do `aurora_municipios`.
4. [ ] Seguir pendências anteriores de servidor: conferir os 7 Parquets setoriais em `data/parquet/` e rodar `TestEconomiaRegionalOrientacoesTodasRDs` no Docker Linux.

## Bloqueios / validações pendentes

- Validar status de publicação Docker (`hugoavmedeiros/aurora_municipios-api:latest`) e conferência visual no navegador (`Ctrl+F5`).
- `go test` local no Windows falha no link CGO de `libduckdb.a` via MinGW; executar testes no container Linux.
- Rebuild da imagem Docker e validação visual no navegador (`Ctrl+F5`) pendentes após push.

## Prompt inicial da próxima sessão

> Leia `AGENTS.md` e `HANDOFF.md`. Confirme o status de `feat/aurora-icons-logos` (merge em `main` e deploy Docker), valide no ambiente servido os ícones SVG proprietários, o PWA e o bloqueio de NTs por setor, e avance nos testes/pendências dos Parquets setoriais. Ao final, valide com `go vet ./...` e `node --check` e atualize `CHANGELOG.md`.
