# Contexto Técnico de UI/UX — Aurora Municípios

## 1. Padrão Visual e Estrutura
- **Tipografia e Ícones:** Fonte global `'Jost', sans-serif` (incluindo `.dataTables_wrapper`, inputs e botões) via `www/css/core.css`; ícones com `Material Symbols Outlined` e FontAwesome (`fas`).
- **Paleta Oficial (`www/css/core.css`):** `--aurora-orange` (`#ff5a26`, hover `#e04010`, dark `#c2410c`), `--aurora-amber` (`#f59e0b`), `--aurora-navy` (`#0c2854` / `#0C2856`), `--aurora-creme` (`#fbf7e8`), `--aurora-bg` (`#f7f4f2`) e fundo geral `#F8FAFC`.
- **Arquitetura Front-end:** Go `html/template` (`templates/*.html`) + JS modular (`www/js/*.js`) + CSS estático (`www/style.css`, `www/css/core.css`), sem pipeline Node/Tailwind CLI em build.
- **Navegação e Abas:** Abas client-side via `.tab-pane` / `.tab-pane.active` (sem Bootstrap tab/bslib). Em `templates/base.html`, `Programas` fica entre `Municípios` e `NTs`; marca CONDEPE removida.
- **Componentes Recorrentes (`Regiões`):**
  - Topbar sticky com scrollspy (`.rd-spy-btn`) apontando para `#sec_rd_resumo_executivo`, `#sec_cluster0`, `#sec_mapa_multi_rd` e `#sec_matriz_rd`.
  - KPIs no topo com `.kpi-modern-card` (borda esquerda colorida); síntese executiva em hero Bento de 2 cards (`Alternativa 3`, sem faixa sólida estourada) + grid 3x2 de *Information Cards* unificando indicadores e sínteses dos clusters.
  - Mapas padronizados em altura: `.ficha-map-wrapper` (`330px`) no Mapa 1 e `.ficha-mapa-multi-wrapper` (`390px`) no Mapa 2.

## 2. Decisões e Armadilhas Resolvidas
- **Binário vs. Handlers Go (`Regiões` zerada):** `/api/regioes/filtros` e `/api/regioes/data` dependem das 11 regionalizações de `handlers/regioes.go` (`RegionalizacoesDisponiveis`). Se `bin/server.exe` estiver desatualizado, `Regiões` renderiza `0` municípios e síntese vazia.
- **Link CGO DuckDB no Windows:** `gcc` do MinGW 16 (`C:\ProgramData\mingw64`) falha com `__emutls_v._ZSt11__once_call` em `libduckdb.a`. Compilar localmente usando `C:\RBuildTools\4.3\x86_64-w64-mingw32.static.posix\bin` no `PATH` (sempre gerando em `bin/server.exe`).
- **Unificação de 6 para 2 Mapas (`www/js/regioes.js`):**
  - **Mapa 1 (`#sec_cluster0`):** Camadas territoriais + REGIC (`Polígonos`, `Redes Internas/Estaduais/Nacionais`). Indicador `'ia'` (*Índice de Atração*) foi removido do seletor (`INDICADORES_CLUSTER0_PADRAO`, `GRUPOS_CLUSTER_SELECT[0]`); padrão agora é `'cgt'` (`varAtivaCluster[0] = 'cgt'`).
  - **Mapa 2 (`#sec_mapa_multi_rd`):** Indicadores multidimensionais selecionáveis pelo usuário, com gráfico histórico de colunas **colapsável e oculto por padrão** (menor altura).
- **Ranking de Municípios (`renderizarCardsRankingRD`):** Usa `leading-snug break-words` (nunca `text-truncate`) para não cortar nomes longos como *Arranjo Populacional...* e *Vitória de Santo Antão*. Mapa 1 omite `Anterior`/`Variação` (sem série histórica); Mapa 2 exibe sempre que disponível.
- **Matriz Diagnóstica:** Observer vinculado ao ID `#rd_tabela_matriz_municipios` (não alterar ID). Badges CAPAG unificados, linhas clicáveis para drill-down em `Municípios` e remoção de jargão `"Bloco D"`.

## 3. Pendências Atuais
- Branch `test/ui-ux-quick-wins` contém as melhorias de UI/UX ainda não comitadas (commit/push e Docker sob responsabilidade humana, conforme `AGENTS.md`).
- Validar visualmente no navegador (`http://localhost:8080/#regioes`, com `Ctrl+F5`) a última rodada em `Regiões`:
  - Síntese executiva, KPIs e matriz carregando dados completos após recompilação de `bin/server.exe`.
  - Quebra de linha nos cards de ranking e `CGT` ativo por padrão no Mapa 1.

## 4. Referências e Princípios de Design
- **Hero Bento & Métrica Limpa (referência visual anexada de hero/banner):**
  - Substituir banners horizontais full-bleed em laranja saturado por layout em 2 cards com respiro lateral e contraste suave.
  - Usar a cor primária (`#ff5a26`) apenas em bordas, ícones e badges pontuais para preservar legibilidade.
- **Information Cards Editoriais (referências anexadas de cards limpos e listas numeradas):**
  - Trocar pílulas densas por cards brancos unificados, padding generoso, divisórias sutis (`border-slate-100`) e hierarquia clara entre métrica e texto analítico.
- **Ranking em Cards Estilo Tabela de UFs (referência anexada de ranking comparativo):**
  - Estruturar cada item como mini-ficha comparativa (badge circular de posição, nome completo com quebra de linha, valor `Atual` em destaque e `Anterior`/`Variação` quando aplicável), destacando em laranja os municípios da região selecionada.
