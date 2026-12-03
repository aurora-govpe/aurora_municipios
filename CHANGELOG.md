## 2026-12-03 13h45
Resumo para nova conversa:

Os 5 componentes de card (Banner Bento, Card de Navegação, KPI Card 5 linhas, Info Card e Combo Card) foram padronizados em core.css, Regiões, UFs e Municípios, com limites de grid definidos (máx. 4 KPIs/linha; máx. 3 Info/Combo cards/linha).
A aba Programas foi desabilitada de forma reversível (AURORA_ENABLE_PROGRAMAS = false + d-none), as badges de fonte foram removidas de Regiões/UFs e a barra sticky de scrollspy foi adicionada em UFs.
Tudo foi commitado e enviado para main (c09093a); restam apenas as exceções documentadas (landing.html inline e tematicas.html se reativada) e o rebuild Docker no servidor.
