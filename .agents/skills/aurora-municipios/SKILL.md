---
name: aurora-municipios
description: >-
  Padrões modulares de backend Go/DuckDB, UI/UX e validação de entregas do
  repositório aurora_municipios. Carregue apenas o módulo da camada em edição.
---

# Aurora Municípios — Roteador de Módulos

Leia **somente** os módulos necessários para a tarefa atual (não carregue todos de uma vez):

| Tarefa / Camada | Arquivo de referência | Memória complementar |
| :--- | :--- | :--- |
| Rotas Gin, `main.go`, `handlers/`, SQL/DuckDB/Parquet, e-Fisco, REGIC, GeoJSON | [backend-go.md](./references/backend-go.md) | `.antigravity/knowledge/aurora_municipios_contexto_backend.md` |
| `templates/`, `www/css/`, `www/js/`, cards, DataTables, CSV, MapLibre, linguagem de UI | [ui-padrao.md](./references/ui-padrao.md) | `.antigravity/knowledge/aurora_municipios_contexto_ui_ux.md` |
| Fechamento de tarefa, validação local, `CHANGELOG.md`, docs | [validacao-entrega.md](./references/validacao-entrega.md) | — |
| Auditoria visual desktop/mobile e impressão (*Início* e *Fichas*) | [auditoria-visual.md](./references/auditoria-visual.md) | — |

## Consulta sob demanda (nunca ler inteiros)
- Tokens estendidos (`RD_PALETTE`, `MOD_META`, CAPAG, sombras, `@media print`): use `rg` em `docs/design/brand-core.md`.
- Catálogo de ícones FA6 existentes: use `rg` em `docs/design/inventario-icones.md`.

As restrições gerais de Git, Docker e servidores locais ficam no `AGENTS.md`.