## 2026-12-16 13h25 (branch `feat/pernambuco-em-rede`)
Resumo das entregas e consolidação de arquitetura:

- **Integração Pernambuco em Rede (Backend):** criado `handlers/redes.go` (`InitRedesData` + 9 endpoints `/redes/*`) e adicionadas as regionalizações `rede_imediata` e `rede_regional` em `handlers/regioes.go` (totalizando 13 recortes regionais).
- **Aba Regiões (`templates/regioes.html`, `www/js/regioes.js`, `www/js/redes_subaba.js`):**
  - Unificado o *Resumo Executivo Integrado* com indicadores de acessibilidade, saúde hospitalar (CNES/SIH, ICSAP, retenção), educação básica/superior, conectividade (IBC Anatel) e aderência às divisões oficiais.
  - Adicionada a Subaba 3 (**Redes & Aderência**): Panorama das 25 Redes, Ficha da Rede (2011×2018) e Comparador de Divisões (Matriz 27×27).
  - **Enxugamento e migração:** removido o *Mapa 2: Multidimensional*, substituído o *Mapa 1* por resumo territorial/REGIC leve com atalhos diretos para a aba **Mapas**, e enxugada a *Matriz Diagnóstica dos Municípios* para focar nos indicadores-chave do resumo com ponte direta para a aba **Municípios**.
- **Aba Mapas (`templates/mapas.html`, `www/js/mapas.js`, `www/css/mapas.css`, `www/js/redes.js`):**
  - Cabeçalho compacto com 4 modos (`Geral`, `Indicadores`, `Economia`, `Redes`) e 6 lentes exclusivas em `Redes` (`Redes`, `Acesso`, `Saúde`, `Fluxos OD`, `Educação`, `Econ./Infra`), com camadas clusterizadas (Hospitais SUS, Escolas Est./Fed., Campi/Sedes IES), alcance de polos (100 km), *bypass* e mudanças 2011→2018.
  - Migrado o painel de **Ranking** de Regiões (`#mapas_ranking_panel`) e adicionado suporte a filtro por qualquer regionalização vinda de Regiões (`abrirAbaMapasComRecorte`).
- **Linguagem da interface:** removidos termos técnicos internos (`Gold`, `Parquet`) de badges, alertas e referências visíveis ao usuário (`mapas.js`, `gastos_estaduais.js`, `ficha.js`).
- **Validação:** `go vet ./...` e `node --check` aprovados nos arquivos alterados; pendente revisão humana, commit/merge e rebuild Docker.

## 2026-12-03 13h45
Resumo para nova conversa:

Os 5 componentes de card (Banner Bento, Card de Navegação, KPI Card 5 linhas, Info Card e Combo Card) foram padronizados em core.css, Regiões, UFs e Municípios, com limites de grid definidos (máx. 4 KPIs/linha; máx. 3 Info/Combo cards/linha).
A aba Programas foi desabilitada de forma reversível (AURORA_ENABLE_PROGRAMAS = false + d-none), as badges de fonte foram removidas de Regiões/UFs e a barra sticky de scrollspy foi adicionada em UFs.
Tudo foi commitado e enviado para main (c09093a); restam apenas as exceções documentadas (landing.html inline e tematicas.html se reativada) e o rebuild Docker no servidor.
