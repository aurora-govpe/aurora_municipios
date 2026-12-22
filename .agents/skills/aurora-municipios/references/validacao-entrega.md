# Validação e Fechamento — Aurora Municípios

Siga as restrições de Git, Docker e servidores locais do `AGENTS.md`. Não deixe binários soltos na raiz.

## 1. Validação Técnica Local
- **Backend Go:** rode `go vet ./...`.
  - Não rode `go build` nem `go test` localmente no Windows: o link CGO com `libduckdb.a` via MinGW falha (`__emutls_v._ZSt11__once_call`). A compilação completa ocorre via Docker (`aurora_municipios_teste:local`).
- **Frontend JS:** rode `node --check <caminho/arquivo.js>` em todos os `.js` alterados.

## 2. Auditoria de UI (se alterou `templates/` ou `www/`)
- Confira os itens das seções **3** (termos proibidos e Nota de Escopo) e **4** (`data-order` e CSV `pt-BR`) de [ui-padrao.md](./ui-padrao.md).
- Se a tarefa incluir inspeção visual do *Início* ou das *Fichas Municipais*, carregue [auditoria-visual.md](./auditoria-visual.md).

## 3. Documentação Obrigatória de Fechamento
1. **`CHANGELOG.md`:** entrada datada no topo resumindo mudanças, arquivos afetados e comandos de validação executados.
2. **`.antigravity/knowledge/`:** atualize `aurora_municipios_contexto_backend.md` e/ou `aurora_municipios_contexto_ui_ux.md` quando houver novas rotas, módulos, regras de arquitetura ou mudanças relevantes de UI/UX.
3. **`README.md`:** atualize quando aplicável (novos módulos, diretórios ou pré-requisitos).
4. **Reportar:** informe que está pronto para revisão humana (e, se aplicável, sugira rodar `$deploy-comandos` para gerar os comandos de publicação).