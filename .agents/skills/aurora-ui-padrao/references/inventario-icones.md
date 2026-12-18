# Inventário de Ícones — Plataforma Aurora (`aurora_municipios`)

> **Biblioteca predominante:** Font Awesome 6.4.0 (`fas fa-*`) via CDN.
> **Material Symbols:** A classe `.material-symbols-outlined` está declarada em `www/css/core.css` (`'FILL' 0, 'wght' 700, 'GRAD' 0, 'opsz' 48`), porém não há ocorrências ativas nos templates HTML ou scripts JS inspecionados.
> **Caracteres especiais de UI:** Setas Unicode (`↑`, `↓`, `↔`) usadas em badges de tendência em `www/js/gastos_estaduais.js` (e `#` / `R$` em botões de métrica).

---

## 1. Navegação e Topbar

| Nome Semântico Proposto | Ícone Atual no Código | Onde Aparece (Arquivo / Componente / Tamanho aprox.) | Prioridade |
| :--- | :--- | :--- | :--- |
| `nav-inicio` | `fas fa-house` | `templates/base.html` (dropdown principal da topbar e botão ativo `#aurora_nav_ativa_icon`; ~`12px`–`14px`). | Alta |
| `nav-ufs` | `fas fa-chart-column` | `templates/base.html` (dropdown principal), `templates/landing.html` (card de navegação ~`20px`). | Alta |
| `nav-regioes` | `fas fa-map-location-dot` | `templates/base.html` (dropdown principal), `templates/landing.html` (card ~`20px`), `templates/regioes.html` (subaba Diagnóstico ~`12px`). | Alta |
| `nav-municipios` | `fas fa-city` | `templates/base.html` (dropdown principal), `templates/landing.html` (card ~`20px`). | Alta |
| `nav-mapas` | `fas fa-layer-group` | `templates/base.html` (dropdown principal), `templates/landing.html` (card ~`20px`). | Alta |
| `nav-gastos-estaduais` | `fas fa-landmark` | `templates/base.html` (dropdown principal), `templates/landing.html` (card ~`20px` e badge Gov. PE). | Alta |
| `nav-programas` | `fas fa-layer-group` | `templates/base.html` (item oculto `data-feature="programas"`), `templates/landing.html` (card ~`20px`). | Média |
| `nav-notas-tecnicas` | `fas fa-file-lines` | `templates/base.html` (dropdown principal), `templates/nts.html` (badge Publicações Oficiais ~`12px`). | Alta |
| `nav-metadados` | `fas fa-book` | `templates/base.html` (dropdown principal), `templates/landing.html` (card ~`20px`). | Alta |
| `nav-sobre-equipe` | `fas fa-users` | `templates/base.html` (dropdown principal ~`12px`). | Alta |
| `nav-hub-seplag` | `fas fa-th-large` | `templates/base.html` (botão Hub Seplag na topbar e item mobile ~`12px`). | Alta |
| `nav-comparativo` | `fas fa-code-compare` | `templates/regioes.html`, `templates/ficha.html` (botões de subaba Comparativo ~`12px`). | Média |
| `nav-ficha-municipal` | `fas fa-file-invoice` | `templates/ficha.html` (botão de subaba Ficha Municipal ~`12px`). | Média |
| `nav-secoes-bussola` | `fas fa-compass` | `templates/landing.html` (~`20px`), `templates/ufs.html` (menu Eixos ~`14px`), `templates/ficha.html` (menu Seções ~`12px`). | Média |
| `nav-mapa-geral` | `fas fa-map` | `templates/landing.html` (~`14px`–`16px`), `templates/ficha.html` (menu Seções ~`12px`), `templates/mapas.html` (chip Base Territorial ~`12px`). | Média |
| `nav-mapa-multi` | `fas fa-map-marked-alt` | `templates/ficha.html` (menu Seções, título Mapa Geral ~`12px`–`14px`), `templates/gastos_estaduais.html` (seção Mapa Municipal ~`20px`). | Média |
| `nav-modulos-estrutura` | `fas fa-sitemap` | `templates/landing.html` (título da seção *O Que Você Encontra no Aurora* ~`20px`). | Média |
| `nav-voltar-hub` | `fas fa-arrow-left` | `templates/landing.html` (botão *Hub SEPLAG Digital* no hero ~`12px`). | Média |
| `nav-ir-para` | `fas fa-arrow-right` | `templates/landing.html`, `templates/mapas.html`, `www/js/kpi_estetica_modal.js`, `www/js/ufs.js`, `www/js/gastos_estaduais.js` (botões de ação e cards ~`12px`). | Média |
| `nav-link-externo` | `fas fa-arrow-up-right-from-square` / `fa-external-link-alt` | `templates/base.html`, `templates/landing.html`, `templates/nts.html` (links externos ~`10px`–`12px`). | Baixa |
| `nav-busca` | `fas fa-search` | `templates/landing.html`, `templates/mapas.html`, `templates/gastos_estaduais.html` (inputs de busca ~`12px`–`14px`). | Média |
| `nav-localidade-pin` | `fas fa-location-dot` | `templates/regioes.html`, `templates/ficha.html`, `templates/mapas.html` (seletores de RD/município/recorte ~`12px`–`14px`). | Média |

---

## 2. Dimensões Temáticas e KPIs

| Nome Semântico Proposto | Ícone Atual no Código | Onde Aparece (Arquivo / Componente / Tamanho aprox.) | Prioridade |
| :--- | :--- | :--- | :--- |
| `dim-seguranca` | `fas fa-shield-halved` | `templates/landing.html`, `templates/ufs.html`, `templates/ficha.html`, `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (Eixo 2, KPIs de MVI/CVP ~`14px`–`18px`). | Alta |
| `dim-seguranca-alt` | `fas fa-shield-alt` | `www/js/ufs.js` (`obterConfigUFs` para despesas de segurança ~`16px`). | Baixa |
| `dim-seguranca-mvi` | `fas fa-skull-crossbones` | `www/js/ufs.js` (`obterConfigUFs` para `tx_mvi` / `mvi` ~`16px`). | Média |
| `dim-seguranca-feminicidio` | `fas fa-person-dress` | `www/js/ufs.js` (`obterConfigUFs` para `tx_feminicidio` / `feminicidio` ~`16px`). | Média |
| `dim-seguranca-ocorrencia` | `fas fa-person-falling-burst` | `www/js/ufs.js` (`obterConfigUFs` padrão para taxas de segurança ~`16px`). | Média |
| `dim-seguranca-celular` | `fas fa-mobile-screen-button` | `www/js/ufs.js` (`obterConfigUFs` para `tx_rfcelular` / `rf_celular` ~`16px`). | Média |
| `dim-seguranca-carceraria` | `fas fa-building-shield` | `www/js/ufs.js` (`obterConfigUFs` para `pop_carceraria` ~`16px`). | Média |
| `dim-educacao` | `fas fa-graduation-cap` | `templates/ficha.html` (menu), `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (IDEB, IDEPE, Alfabetização ~`16px`). | Alta |
| `dim-educacao-leitura` | `fas fa-book-reader` | `www/js/ufs.js` (`obterConfigUFs` para despesas com educação ~`16px`). | Média |
| `dim-educacao-abandono` | `fas fa-user-xmark` | `www/js/ufs.js` (`obterConfigUFs` para abandono escolar ~`16px`). | Média |
| `dim-educacao-fluxo` | `fas fa-clock-rotate-left` | `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (TDI, reprovação, série histórica ~`14px`–`16px`). | Média |
| `dim-educacao-infantil` | `fas fa-children` | `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (creches, pré-escola, aprovação ~`16px`). | Média |
| `dim-conhecimento-inovacao` | `fas fa-lightbulb` | `templates/ufs.html` (Eixo 1 ~`14px`–`20px`), `templates/tematicas.html` (Eficiência Energética ~`12px`). | Alta |
| `dim-saude` | `fas fa-heartbeat` / `fa-heart-pulse` | `templates/ufs.html` (Eixo 3), `templates/ficha.html`, `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (~`14px`–`20px`). | Alta |
| `dim-saneamento-agua` | `fas fa-droplet` / `fa-glass-water` | `templates/tematicas.html`, `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (abastecimento e consumo de água ~`16px`). | Alta |
| `dim-saneamento-esgoto` | `fas fa-faucet-droplet` / `fa-faucet-drip` | `templates/ficha.html`, `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (esgotamento sanitário ~`12px`–`16px`). | Alta |
| `dim-vulnerabilidade-social` | `fas fa-hand-holding-heart` | `templates/ficha.html`, `www/js/kpi_estetica_modal.js`, `www/js/gastos_estaduais.js` (CadÚnico, IVCAD, MOD 50 ~`14px`–`16px`). | Alta |
| `dim-social-protecao` | `fas fa-hands-holding-child` / `fa-shield-heart` | `www/js/kpi_estetica_modal.js` (fallback social ~`16px`), `templates/tematicas.html` (SAS ~`12px`). | Média |
| `dim-seguranca-alimentar` | `fas fa-utensils` | `templates/landing.html`, `templates/tematicas.html`, `www/js/kpi_estetica_modal.js` (Cozinhas Comunitárias / Mães de PE ~`14px`–`16px`). | Alta |
| `dim-economia-pib` | `fas fa-chart-line` | `templates/landing.html`, `templates/ufs.html`, `templates/gastos_estaduais.html`, `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (~`14px`–`20px`). | Alta |
| `dim-economia-recursos` | `fas fa-sack-dollar` | `templates/landing.html`, `templates/regioes.html`, `www/js/ufs.js`, `www/js/gastos_estaduais.js` (PIB / Valor Liquidado ~`16px`–`18px`). | Alta |
| `dim-economia-trabalho` | `fas fa-briefcase` | `templates/regioes.html`, `templates/ficha.html`, `www/js/ufs.js` (vínculos formais, vocações, produtividade ~`12px`–`16px`). | Alta |
| `dim-economia-industria` | `fas fa-industry` | `templates/regioes.html`, `templates/ficha.html`, `templates/mapas.html` (CNAE, APL, Economia Regional ~`12px`–`14px`). | Alta |
| `dim-economia-comercio` | `fas fa-store` | `templates/ficha.html` (menu Serviços & Comércio ~`12px`). | Média |
| `dim-economia-comex` | `fas fa-ship` | `www/js/kpi_estetica_modal.js` (exportações/importações), `www/js/ufs.js` (Suape ~`16px`). | Média |
| `dim-economia-turismo` | `fas fa-suitcase-rolling` / `fa-plane-departure` | `www/js/ufs.js` (`iatur_*`, movimentação aeroportuária ~`16px`). | Média |
| `dim-economia-renda` | `fas fa-wallet` / `fa-money-bill-wave` | `www/js/ufs.js` (PIB per capita, receitas ~`16px`). | Média |
| `dim-fiscal-gestao` | `fas fa-scale-balanced` / `fa-balance-scale` | `templates/ufs.html` (Eixo 5), `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (LRF, DTP ~`14px`–`20px`). | Alta |
| `dim-fiscal-institucional` | `fas fa-building-columns` | `templates/ficha.html`, `templates/gastos_estaduais.html`, `templates/tematicas.html`, `www/js/gastos_estaduais.js` (CAPAG, UGs, MOD 41 ~`12px`–`16px`). | Alta |
| `dim-fiscal-receitas` | `fas fa-coins` | `templates/ufs.html`, `templates/gastos_estaduais.html`, `www/js/ufs.js` (IPCA, Fontes de Recurso, Receitas ~`14px`–`16px`). | Média |
| `dim-fiscal-despesas` | `fas fa-hand-holding-dollar` / `fa-hand-holding-usd` | `templates/regioes.html`, `templates/ufs.html`, `www/js/kpi_estetica_modal.js` (investimentos, PCP, cofinanciamento ~`14px`–`16px`). | Média |
| `dim-fiscal-emendas` | `fas fa-file-invoice-dollar` / `fa-file-signature` | `templates/ficha.html`, `templates/gastos_estaduais.html`, `www/js/ufs.js` (emendas, dívida, tarifas ~`12px`–`20px`). | Média |
| `dim-fiscal-parcerias` | `fas fa-handshake` | `www/js/gastos_estaduais.js` (MOD 70 Consórcios Públicos ~`12px`). | Média |
| `dim-fiscal-transferencias` | `fas fa-diagram-project` | `templates/ficha.html`, `templates/gastos_estaduais.html`, `www/js/gastos_estaduais.js` (Programas/Obras, Fontes, MOD 90 ~`12px`–`20px`). | Média |
| `dim-demografia-populacao` | `fas fa-users` / `fa-user-group` | `templates/landing.html`, `templates/regioes.html`, `templates/ficha.html`, `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (~`12px`–`18px`). | Alta |
| `dim-demografia-desocupacao` | `fas fa-user-slash` | `www/js/ufs.js` (`taxa_desocupacao` ~`16px`). | Média |
| `dim-demografia-ocupacao` | `fas fa-user-tie` | `templates/ficha.html` (Prefeito), `www/js/ufs.js` (população ocupada ~`16px`). | Média |
| `dim-demografia-quilombolas` | `fas fa-people-group` | `templates/ficha.html` (card População Quilombola ~`12px`). | Média |
| `dim-demografia-indigenas` | `fas fa-feather-pointed` | `templates/ficha.html` (card População Indígena ~`12px`). | Média |
| `dim-territorio-global` | `fas fa-earth-americas` | `templates/ficha.html` (Perfil Territorial), `templates/mapas.html` (Recorte Brasil ~`12px`–`14px`). | Média |
| `dim-territorio-area` | `fas fa-ruler-combined` | `templates/ficha.html` (Área Territorial), `templates/metadados.html` (Limiar de Corte ~`12px`). | Baixa |
| `dim-sustentabilidade-meio-ambiente` | `fas fa-tree` / `fa-leaf` / `fa-mountain-sun` | `templates/ufs.html` (Eixo 4), `templates/ficha.html` (Pop. Rural), `www/js/ufs.js` (UCs, gestão ambiental ~`12px`–`20px`). | Alta |
| `dim-energia-renovavel` | `fas fa-solar-panel` / `fa-wind` | `www/js/ufs.js` (`qtd_energia_solar`, `qtd_energia_eolica` ~`16px`). | Média |
| `dim-agropecuaria` | `fas fa-wheat-awn` | `templates/ficha.html` (menu), `www/js/ufs.js` (produção por hectare ~`12px`–`16px`). | Média |
| `dim-tecnologia-conectividade` | `fas fa-microchip` / `fa-wifi` | `templates/ficha.html` (Fibra), `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (4G, C&T ~`12px`–`16px`). | Média |
| `dim-infraestrutura-obras` | `fas fa-helmet-safety` / `fa-road` / `fa-bus` / `fa-bus-school` | `templates/tematicas.html`, `www/js/ufs.js` (Obras, Conectividade Logística, Transporte Escolar ~`12px`–`16px`). | Média |
| `dim-habitacao-empresas` | `fas fa-building` / `fa-house-chimney` / `fa-house-circle-exclamation` | `templates/landing.html`, `templates/ficha.html`, `templates/tematicas.html`, `www/js/gastos_estaduais.js`, `www/js/ufs.js` (~`12px`–`16px`). | Média |
| `dim-diversidade-setorial` | `fas fa-cubes` / `fa-shapes` | `templates/regioes.html`, `templates/gastos_estaduais.html`, `templates/mapas.html`, `templates/tematicas.html` (~`12px`–`20px`). | Média |
| `dim-analise-estrategica` | `fas fa-chart-pie` / `fa-chart-area` / `fa-chart-simple` / `fa-bullseye` | `templates/landing.html`, `templates/regioes.html`, `templates/ufs.html`, `templates/ficha.html`, `templates/mapas.html`, `templates/metadados.html` (~`12px`–`16px`). | Média |

---

## 3. Ações de Interface e Controles

| Nome Semântico Proposto | Ícone Atual no Código | Onde Aparece (Arquivo / Componente / Tamanho aprox.) | Prioridade |
| :--- | :--- | :--- | :--- |
| `acao-exportar-pdf` | `fas fa-file-pdf` | `templates/regioes.html`, `templates/ufs.html`, `templates/ficha.html`, `templates/gastos_estaduais.html`, `templates/metadados.html` (botões Salvar PDF ~`12px`–`14px`). | Média |
| `acao-resumo-executivo` | `fas fa-file-contract` | `templates/ficha.html` (botão Resumo Executivo ~`12px`). | Média |
| `acao-exportar-csv` | `fas fa-download` | `templates/gastos_estaduais.html` (botão exportar CSV ~`12px`). | Média |
| `acao-ia-assistente` | `fas fa-robot` / `fas fa-comments` | `templates/landing.html` (card *Assistente de Dados Aurora* ~`20px` e botão *Conversar com a Aurora* ~`12px`). | Alta |
| `acao-chat-enviar` | `fas fa-paper-plane` | `templates/base.html` (botão enviar mensagem no chat Aurora ~`14px`). | Média |
| `acao-chat-limpar` | `fas fa-rotate-left` | `templates/base.html` (botão limpar conversa do chat Aurora ~`12px`). | Média |
| `acao-recarregar` | `fas fa-rotate-right` | `templates/nts.html` (recarregar iframe), `www/js/core.js` (botão tentar novamente ~`12px`). | Baixa |
| `acao-fechar` | `fas fa-times` | `templates/base.html` (fechar chat), `templates/mapas.html` (fechar drawer ~`12px`–`14px`). | Média |
| `acao-voltar-topo` | `fas fa-arrow-up` | `templates/base.html` (`#btn-back-to-top` flutuante ~`16px`). | Média |
| `acao-kpi-metadados` | `fas fa-info` | `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (botão `i` nos KPIs ~`11.5px`). | Média |
| `acao-mapa-zoom-in` | `fas fa-plus` | `templates/mapas.html` (controle de zoom `+` ~`12px`). | Baixa |
| `acao-mapa-zoom-out` | `fas fa-minus` | `templates/mapas.html` (controle de zoom `-` ~`12px`). | Baixa |
| `acao-mapa-enquadrar` | `fas fa-crosshairs` | `templates/ficha.html` (botão Enquadrar no Mapa Geral ~`12px`). | Baixa |
| `acao-mapa-camadas` | `fas fa-sliders` | `templates/mapas.html`, `templates/tematicas.html` (toggle painel mobile / seleção temática ~`12px`–`14px`). | Média |
| `acao-mapa-redes` | `fas fa-network-wired` / `fa-share-nodes` / `fa-border-all` | `templates/mapas.html` (chips de base territorial e fluxos REGIC ~`12px`). | Baixa |
| `acao-filtrar` | `fas fa-filter` / `fa-filter-circle-xmark` | `templates/gastos_estaduais.html` (select Fonte Agregada e botão Limpar filtros ~`12px`–`14px`). | Média |
| `acao-selecionar-data` | `fas fa-calendar-alt` / `fa-calendar-check` / `fa-clock` | `templates/landing.html`, `templates/gastos_estaduais.html`, `www/js/ufs.js` (~`12px`–`14px`). | Baixa |
| `acao-expandir-dropdown` | `fas fa-chevron-down` / `fa-chevron-up` | `templates/ufs.html` (menu Eixos ~`10px`), `templates/tematicas.html` (recolher painel ~`12px`). | Baixa |
| `acao-tabela` | `fas fa-table` | `templates/gastos_estaduais.html` (cabeçalho Detalhamento Analítico ~`20px`). | Baixa |
| `acao-favorito-marcador` | `fas fa-bookmark` | `templates/nts.html` (label Selecionar NT ~`12px`). | Baixa |
| `acao-metodologia-calculo` | `fas fa-book-open` / `fa-calculator` | `templates/regioes.html`, `templates/metadados.html` (cards explicativos e fórmulas ~`12px`). | Baixa |
| `acao-contato-email` | `fas fa-envelope` | `templates/sobre.html` (badges de e-mail da equipe ~`12px`). | Baixa |
| `acao-comemoracao-aniversario` | `fas fa-cake-candles` | `templates/ficha.html` (badge aniversário do município ~`12px`). | Baixa |

---

## 4. Status e Alertas

| Nome Semântico Proposto | Ícone Atual no Código | Onde Aparece (Arquivo / Componente / Tamanho aprox.) | Prioridade |
| :--- | :--- | :--- | :--- |
| `status-alerta-atencao` | `fas fa-triangle-exclamation` | `www/js/core.js` (alerta de erro ~`18px`), `templates/regioes.html` (alerta eSocial ~`12px`), `www/js/ufs.js` (perdas de água ~`16px`). | Alta |
| `status-informacao` | `fas fa-circle-info` | `templates/regioes.html` (aviso não-RD ~`14px`), `templates/mapas.html` (rodapé da sidebar ~`11px`). | Média |
| `status-carregando` | `fas fa-circle-notch fa-spin` / `fa-spinner fa-spin` | `www/js/app.js` (chat digitando ~`14px`), `www/js/kpi_estetica_modal.js` (carregando modal ~`14px`). | Média |
| `status-vazio` | `fas fa-inbox` | `www/js/core.js` (`renderizarEstadoVazioAurora` ~`24px`). | Baixa |
| `status-ranking-destaque` | `fas fa-trophy` | `www/js/kpi_estetica_modal.js`, `www/js/ufs.js` (badge de ranking PE/BR e modal de ranking ~`11px`–`14px`). | Média |
| `status-tendencia-alta` | `fas fa-arrow-up` / Unicode `↑` | `www/js/kpi_estetica_modal.js` (variação e polaridade positiva ~`11px`), `www/js/gastos_estaduais.js` (`↑ Crescimento`). | Alta |
| `status-tendencia-baixa` | `fas fa-arrow-down` / Unicode `↓` | `www/js/kpi_estetica_modal.js` (variação e polaridade negativa ~`11px`), `www/js/gastos_estaduais.js` (`↓ Redução`). | Alta |
| `status-tendencia-estavel` | `fas fa-arrows-left-right` / Unicode `↔` | `www/js/kpi_estetica_modal.js` (polaridade contextual/neutra ~`11px`), `www/js/gastos_estaduais.js` (`↔ Estável`). | Alta |
| `status-direcao-desejavel` | `fas fa-arrow-trend-up` | `templates/metadados.html` (card Direção Desejável no modal de metadados ~`12px`). | Média |
| `status-certificado-vinculo` | `fas fa-certificate` | `www/js/ufs.js` (`obterConfigUFs` para vinculação constitucional ~`16px`). | Baixa |
| `status-base-oficial` | `fas fa-database` | `templates/tematicas.html` (badge Fonte: Secretarias Estaduais ~`12px`). | Baixa |
