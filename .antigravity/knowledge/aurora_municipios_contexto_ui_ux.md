# Aurora Municípios — Contexto de UI/UX

## Arquitetura/Estrutura

- SPA em abas client-side (`.tab-pane.active`); `templates/base.html` centraliza cabeçalho, menu (`aria-current="page"`, retorno de foco) e `mudarAbaAurora` / `iniciarApp`.
- Botões primários e seleções ativas usam `#FF5A26` com texto/ícones brancos (contraste 3,11∶1 para texto pequeno registrado como ressalva nas auditorias).
- `www/css/core.css` padroniza componentes compartilhados (`.aurora-titulo-consulta`, `.aurora-kpi-card` 5 linhas, `.aurora-info-card`, `.aurora-combo-card`, alvos táteis de 44 px).
- **Início** (`landing.html`, `landing.js`): largura máxima 1440 px; guia por perfil em `details`; `.aurora-nav-card` até 3/linha.
- **Municípios** (`ficha.html`, `ficha.js`, `ficha.css`): 13 painéis recolhíveis em `#ficha_bloco_secoes_detalhadas`, comparativo até 3 municípios e card contextual da RD (`#ficha_eco_rd_card`, carga lazy via `/api/economia-regional/resumo-rd`).
- **Regiões** (`regioes.html`, `regioes.js`, `economia_regional.js`, `redes_subaba.js`): subabas **Diagnóstico Regional**, **Comparativo Regional** (até 3 RDs) e **Redes & Aderência**; subseção **Desenvolvimento Regional** (`#sec_desenvolvimento_regional`) exibe QL, HHI, Shift-Share, explicações em linguagem simples com exemplos reais e **Diagnóstico Dinâmico** (`#eco_bloco_orientacoes` — Blocos A e B).
- **UFs** (`ufs.html`, `ufs.js`, `css/ufs.css`): comparativo até 3 UFs em 5 eixos (IDEB rede total, escalas independentes, distinção ausência vs. zero).
- **Programas** (`tematicas.html`, `programa.js`, `AURORA_ENABLE_PROGRAMAS` ativo) e **Mapas** (`mapas.html`, `mapas.js`, `mapas.css`, `redes.js`): suporta escolha de recorte **Pernambuco** (**Mapa Geral** com 13 regionalizações e 6 camadas territoriais, **Indicadores**, **Economia RD** por QL/HHI/Shift-Share, **Redes** REGIC via `fluxos_pe` e **Habitação H3** via `habitacao_h3.js`) e **Brasil (UFs)** (comparativo coroplético das 27 UFs por eixo/indicador/ano, filtro por Grande Região, destaque de PE e drawer lateral com bandeira e benchmarks `NE`/`BR`).
- **Gastos Estaduais** (`gastos_estaduais.html`, `gastos_estaduais.js`), **NTs/Relatórios** (`nts.html`, leitor em tela cheia `#btn_tela_cheia_nt`), **Metadados** (`metadados.html`, modal acessível com os 11 indicadores de Economia Regional) e **Sobre** (`sobre.html`).

## Decisões e Armadilhas Resolvidas

- **Assistente Aurora:** usa `inert` quando fechada, `role="log"` no histórico, é suspensa por modais Bootstrap e tem espaço reservado abaixo da área rolável em Início, Mapas (camadas abertas) e UFs.
- **Fichas Municipais:** `aplicarEsteticaUFsNoCardStatico` (`kpi_estetica_modal.js`) mantém `id="ficha_kpi_*"` no `<span class="aurora-kpi-number">` visível; `carregarDadosFicha` usa `window._fichaReqSeq` contra respostas atrasadas; `renderizarEmendasFicha` filtra por `maxAno`; Iniciativas e Emendas exibem apenas KPIs; `pre_natal` convertido para % na exibição.
- **Fichas Municipais — Separação setorial (`ficha.html`, `ficha.js`):** `#sec_indicadores_economicos` concentra macro trabalho geral, conectividade e comércio exterior; `#sec_servicos` reúne vocações, 5 KPIs e InfoCom; `#sec_industria` exibe vocações, 5 KPIs e apenas 1 card estadual de referência PIM-PF (`#ficha_kpi_pim_indice_pe`, sem séries PE vs. BR redundantes); `#sec_agricultura_estiagem` combina vocações `cnae_agro`, 5 KPIs, PAM/PPM/Aquicultura/SICOR e referência estadual de quebra de safra (LSPA). Navegação sticky inclui atalhos na ordem Economia, Serviços, Indústria, Agropecuária, Dinâmica das Empresas e Fiscal.
- **Regiões (carga programática):** carga inicial leve via `/api/regioes/resumo` (apenas KPIs e Resumo Executivo); `IntersectionObserver` + scrollspy hidratam **Desenvolvimento Regional**, mapas e matriz sob demanda; `consultarPainelRD` descarta respostas atrasadas; PDF completo aguarda painéis recolhidos.
- **Economia Regional / Diagnóstico Dinâmico:** `renderizarOrientacoesDesenvolvimentoRegional` preenche `#eco_orientacoes_cards` em 2 colunas (`bloco_a` Capacidades Existentes, `bloco_b` Novas Capacidades & Lacunas) + alertas metodológicos (formalidade RAIS, transição eSocial 2019–2022, filtro massa crítica).
- **Habitação H3:** `/api/habitacao/h3?parte=resumo` carrega pontos coloridos por quintil (`Q1`–`Q5`) na carga inicial; `parte=hexagonos` e malha `renda_h3_res8_pe.geojson` só carregam em `zoom >= 10` ou ao focar município.
- **Gastos Estaduais:** preserva Nota de Escopo e Nota Metodológica; barra de filtros em `z-index: 1035` e menu em `1055`; `fonte_agregada` no agrupamento de fontes.

## Pendências Atuais

- **Auditoria visual `$hallmark` (2026-12-21):** Início, Fichas e Regiões auditadas sem pendências; Programas e Mapas com revisão parcial de Habitação; UFs, Gastos Estaduais, NTs e Metadados com P0–P2 validados em templates/APIs simuladas aguardando revalidação no ambiente servido; Nosso Time não auditada.
- **Validações em ambiente servido (Docker):** conferir troca de municípios em Fichas, carga sob demanda de Habitação H3 e Economia Regional (12 RDs + Comparativo + Diagnóstico Dinâmico), paginação de impressão e `SEE`/`SES`/`Demais Temas` em `#sec_gastos_tematico`.
- **Evoluções opcionais:** consulta espacial/tiles H3 no `aurora-etl` e migração dos KPIs legados de 3 blocos em Programas para 5 linhas.
