# Diretrizes para Agentes de IA - aurora_municipios

Este repositório contém o backend Go de alta performance do projeto Aurora Municípios. Ao desenvolver ou manter este projeto, você deve seguir estritamente as regras de arquitetura e DevOps abaixo:

1. **ETLs são feitos exclusivamente em R no repositório `aurora-etl`**:
   - Nenhum script de extração, transformação ou carga de dados (ETL) em Python, R ou qualquer outra linguagem deve residir na raiz ou no repositório `aurora_municipios`.
   - Toda rotina e pipeline de ETL pertence unicamente ao repositório `aurora-etl` e deve ser escrita em R.
   - **Pasta `data/` é um link simbólico (Directory Junction) para `C:/dados/aurora/`** (emulando o volume `/app/data` no Docker): nunca copie ou duplique arquivos manualmente para `data/`; novos dados devem ser gerados diretamente pelo `aurora-etl` em `C:/dados/aurora/` (subpastas `json/`, `geojson/`, `parquet/`, etc.).

2. **Nenhum executável solto na raiz; usar sempre a pasta `bin/`**:
   - Binários compilados (como `server`, `server.exe`, `aurora-municipios.exe` ou ferramentas auxiliares) nunca devem ser gerados ou versionados na raiz do projeto.
   - Qualquer compilação local deve ter como destino exclusivo a pasta `bin/` (exemplo: `go build -o bin/server.exe main.go`).

3. **Proibido hardcoding de caminhos locais ou listas estáticas de metadados**:
   - Nunca use caminhos absolutos locais do sistema de arquivos (ex: `C:\Users\...`).
   - Use caminhos relativos ao executável/projeto ou obtenha caminhos e configurações dinamicamente via variáveis de ambiente (`os.Getenv`).
   - Não inclua listas estáticas de metadados hardcoded no código; carregue-as a partir dos arquivos de configuração, banco de dados ou schemas dinâmicos.

4. **Controle de versão, Docker e servidores locais sob responsabilidade humana (economia de tokens)**:
   - Não execute `git commit`, `git push`, `git pull`, `docker build`, `docker push` ou `docker pull` automaticamente.
   - Não suba servidores locais (`localhost:8000`, `localhost:8080`) por conta própria, salvo quando solicitado explicitamente para testar um endpoint ou interface.
   - Para validação de código local no Windows, restrinja-se a `go vet ./...` e `node --check` nos arquivos `.js` alterados (não rode `go build` ou `go test` local no Windows, pois o link CGO com `libduckdb.a` via MinGW falha; a compilação do binário é feita via Docker) e informe quando estiver pronto para revisão humana.

5. **Memória do projeto e sincronismo com o ETL:**
   - Antes de iniciar tarefas de backend ou frontend, consulte `.antigravity/knowledge/aurora_municipios_contexto_backend.md` e `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md`.
   - **Verificação obrigatória em toda conversa:** sempre verifique se houve atualização em `.antigravity/knowledge/aurora-etl_contexto_execucao_regionalizada.md` (vínculo direto com a fonte única da verdade no repositório `aurora-etl`). Caso detecte novidades ou alterações nas regras de regionalização/dados do e-Fisco, **informe imediatamente o usuário sobre a atualização** e **atualize o conteúdo da Nota Técnica / Nota Metodológica na aplicação** (`templates/gastos_estaduais.html` e `README.md`, além de eventuais fallbacks em `handlers/gastos_estaduais.go`), **mesmo que o usuário tenha solicitado modificação em outra aba**.

6. **Atualização contínua de `CHANGELOG.md` e documentação:**
   - Sempre que concluir alterações funcionais, estruturais ou de interface, adicione uma entrada datada no topo do `CHANGELOG.md` resumindo as mudanças, os arquivos afetados e a validação executada.
   - Atualize os arquivos em `.antigravity/knowledge/` (e o `README.md`, quando aplicável) sempre que houver novas rotas, módulos, regras de arquitetura ou mudanças relevantes de UI/UX.

7. **Skills do projeto (`.agents/skills/`):**
   - `aurora-ui-padrao`: componentes `.aurora-*` do `core.css`, linguagem institucional, DataTables/CSV `pt-BR` e armadilhas de MapLibre/JS.
   - `aurora-backend-go`: rotas Gin, convenções JSON, env vars e armadilhas de schema DuckDB/Parquet/e-Fisco.
   - `aurora-entrega-validacao`: checklist de validação local no Windows (`go vet`, `node --check`), auditoria de UI e fechamento de `CHANGELOG.md`/knowledge.
   - `aurora-deploy-comandos`: gera os comandos prontos (com `cd` explícito) para o usuário subir alterações para o GitHub e Docker Hub.

- **Padronização de UI:** antes de criar ou alterar cards, banners ou grids, consulte a skill `aurora-ui-padrao` e o inventário de componentes em `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md` (classes `.aurora-*` do `core.css`: Banner Bento, Card de Navegação, KPI Card 5 linhas, Info Card e Combo Card) e reutilize os padrões fechados (máx. 4 KPIs/linha; máx. 3 Info/Combo cards/linha).
- **Linguagem institucional na UI:** nunca exponha jargão técnico interno de pipeline, armazenamento ou metodologia interna (`Gold`, `Parquet`, `DuckDB`, `ETL`, `Handover`, `padrão CONDEPE`, `CONDEPE-FIDEM`, `CONDEPE`) em textos, badges, tooltips, opções de filtro ou alertas visíveis ao usuário final; use termos de domínio ou fonte oficial (ex.: `Censo 2022`, `Base Oficial`, `SIH/SUS`, `REGIC/IBGE`). Em **Gastos Estaduais**, também não expor nomes de colunas internas (`is_credor_municipal`, `is_regionalizado`, `chave_convenio`), `Mapa Coroplético` ou menções/contagens de `subação`/`subações` na UI, e manter visível a Nota de Escopo / Nota Metodológica (Modalidades `40`, `41`, `50`, `70` [incl. `71`] e `90`; Grupos de Despesa `3`, `4` e `5`).
- **Regionalização e Ótica Econômica (Gastos Estaduais):** mapas e rankings municipais devem filtrar `is_regionalizado = 1` em `v_efisco_bridge` (inclui transferências `40, 41, 50, 70` e parcelas regionalizáveis da `90`: Hospitais, De-Para Ação/Credor Tricentenário, Mães de PE, CTM e Chapéu de Palha), enquanto o total estadual e o bloco de Efeito Econômico usam toda a base via `origem_estabelecimento` (`PE`, `Fora de PE`, `Não identificado`) e `criterio_regionalizacao` (ver `.antigravity/knowledge/gastos_estaduais_regionalizacao.md` e `.antigravity/knowledge/aurora-etl_contexto_execucao_regionalizada.md`).
- **Tabelas e Exportações Excel (`pt-BR`):** em tabelas DataTables com células formatadas (moeda `R$`, mês, códigos), preencher `data-order` numérico para garantir ordenação correta em todas as colunas; em exportações CSV voltadas ao Excel em português, usar BOM UTF-8 (`\uFEFF`), delimitador `;` e números formatados em `pt-BR` (vírgula decimal).