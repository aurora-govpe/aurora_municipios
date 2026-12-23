# Diretrizes para Agentes de IA — `aurora_municipios`

docker_image: hugoavmedeiros/aurora_municipios-api:latest

Backend Go (`main.go`, `handlers/`), templates (`templates/`) e assets estáticos (`www/`) do projeto Aurora Municípios. Siga estes guardrails em toda tarefa:

1. **Fronteira com ETL e `data/`:**
   - ETLs rodam exclusivamente em R no repositório `aurora-etl`. Não crie scripts de ETL neste repositório.
   - `data/` no Windows é uma Directory Junction para `C:/dados/aurora/`. Não copie nem duplique arquivos manualmente para `data/`.

2. **Binários e caminhos:**
   - Não deixe executáveis soltos na raiz (eventuais binários auxiliares vão apenas em `bin/`).
   - Não use caminhos locais absolutos (`C:\Users\...`) nem listas estáticas de metadados hardcoded; use caminhos relativos, `os.Getenv` ou carregamento dinâmico.

3. **Git, Docker, servidores e validação local:**
   - Sempre crie uma branch de feature para novas alterações e aguarde validação explícita antes de fazer merge ou push para `main`.
   - Não execute `git commit`, `git push`, `git pull`, `docker build`, `docker push` ou `docker pull` automaticamente.
   - Não suba servidores locais (`localhost:8000`, `localhost:8080`), salvo pedido explícito.
   - No Windows, valide apenas com `go vet ./...` e `node --check <arquivo.js>`. Não rode `go build` nem `go test` localmente (o link CGO com `libduckdb.a` via MinGW falha; o build completo ocorre via Docker).

4. **Memória e sincronismo com `aurora-etl` (sob demanda):**
   - Carregue `.antigravity/knowledge/aurora_municipios_contexto_backend.md` ou `aurora_municipios_contexto_ui_ux.md` apenas quando a tarefa mexer na camada correspondente (ou se explicitamente pedido).
   - Em tarefas de **Gastos Estaduais / e-Fisco / Nota Metodológica**, verifique `.antigravity/knowledge/aurora-etl_contexto_execucao_regionalizada.md`. Se houver novidades nas regras de regionalização/dados, avise antes de alterar e atualize a Nota Metodológica (`templates/gastos_estaduais.html`, `README.md` e fallbacks em `handlers/gastos_estaduais.go`).

5. **Skills disponíveis:**
   - `$aurora-municipios` (`.agents/skills/aurora-municipios/`): roteador modular para `backend-go.md`, `ui-padrao.md`, `validacao-entrega.md` e `auditoria-visual.md`. Carregue **somente** o módulo da camada em edição.
   - `$deploy-comandos` (skill global): gera comandos prontos de GitHub e Docker Hub usando `docker_image:` acima.
   - Ao concluir alterações de código ou UI (não em perguntas rápidas/auditorias), siga `references/validacao-entrega.md` para fechamento de `CHANGELOG.md` e documentação.