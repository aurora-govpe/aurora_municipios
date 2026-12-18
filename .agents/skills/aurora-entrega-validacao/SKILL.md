---
name: aurora-entrega-validacao
description: >-
  Checklist de validação local no Windows, auditoria de linguagem e
  atualização de CHANGELOG.md e .antigravity/knowledge/ ao finalizar entregas
  no repositório aurora_municipios. Use ao concluir qualquer alteração de código
  ou interface antes de reportar ao usuário.
---

# Validação e Entrega — Aurora Municípios

Siga este checklist ao concluir alterações funcionais, estruturais ou de UI.

## 1. Regras Operacionais no Windows e DevOps
- **Nunca** execute `git commit`, `git push`, `git pull`, `docker build`, `docker push` ou `docker pull` automaticamente.
- **Nunca** suba servidores locais (`localhost:8000`, `localhost:8080`) por conta própria, salvo pedido explícito do usuário.
- **Nunca** gere binários soltos na raiz; qualquer compilação local deve ir exclusivamente para `bin/` (ex.: `go build -o bin/server.exe main.go`).

## 2. Validação Técnica Local
- **Backend Go:** rode `go vet ./...`.
  - *Importante:* **não** rode `go build` ou `go test` localmente no Windows, pois o link CGO com `libduckdb.a` via MinGW falha (`__emutls_v._ZSt11__once_call`). A compilação completa do binário é feita via Docker (`aurora_municipios_teste:local`).
- **Frontend JS:** rode `node --check <caminho/arquivo.js>` em **todos** os arquivos `.js` alterados.

## 3. Auditoria Rápida de UI (se alterou `templates/` ou `www/`)
- Confirme que não há termos internos proibidos visíveis ao usuário final (`Gold`, `Parquet`, `DuckDB`, `ETL`, `Handover`, `CONDEPE`, e `subação`/`subações` em Gastos Estaduais).
- Confirme que tabelas DataTables com células formatadas usam `data-order` numérico e exportações CSV usam BOM `\uFEFF`, `;` e formato `pt-BR`.

## 4. Documentação Obrigatória de Fechamento
1. **`CHANGELOG.md`:** adicione uma entrada datada no topo resumindo as mudanças, os arquivos afetados e os comandos de validação executados.
2. **`.antigravity/knowledge/`:** atualize `aurora_municipios_contexto_backend.md` e/ou `aurora_municipios_contexto_ui_ux.md` sempre que houver novas rotas, módulos, regras de arquitetura ou mudanças relevantes de UI/UX.
3. **`README.md`:** atualize quando aplicável (novos módulos, estrutura de diretórios ou pré-requisitos).
4. **Reporte ao usuário:** informe claramente que as alterações estão prontas para revisão humana (e, se aplicável, rebuild Docker / commit).
