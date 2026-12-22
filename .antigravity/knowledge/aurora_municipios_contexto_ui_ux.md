# Aurora Municípios — Contexto de UI/UX

## Arquitetura/Estrutura

- A aplicação usa abas no cliente. O painel visível corresponde a `.tab-pane.active`.
- `templates/base.html` reúne cabeçalho, menu e navegação por `mudarAbaAurora`.
- `iniciarApp` decide a rota inicial a partir do hash. Evitar clique automático em Início antes da leitura da rota, pois ele substitui o destino e os parâmetros.
- O cabeçalho usa estilos comuns de `www/css/core.css` para contraste e alvos móveis de 44 px. O menu mantém um único `aria-current="page"` e devolve o foco ao seletor após a escolha.
- Botões primários e seleções ativas em laranja usam #FF5A26 com texto e ícones brancos. Preservar esse par nas auditorias e registrar a ressalva de contraste de 3,11∶1 para texto pequeno.
- Programas, NTs, Metadados e Sobre usam `.aurora-titulo-consulta` com Jost 900, 24 px no desktop e 20 px no celular. O recuo móvel é de 16 px. Mapas reserva espaço para a assistente abaixo da área rolável quando as camadas estão abertas no celular.
- A assistente usa `inert` quando fechada e `role="log"` no histórico. Abrir o menu até 991,98 px recolhe a conversa sem apagá-la. Tabelas e blocos de código têm rolagem horizontal própria.
- Modais do Bootstrap suspendem a assistente. A fonte bibliográfica substitui temporariamente o diagnóstico municipal e devolve o foco à referência na volta. Os acionadores de séries e metadados devem permanecer focáveis.
- Os templates ficam em `templates/`, os scripts em `www/js/` e os estilos em `www/css/`.
- `core.css` define componentes compartilhados. Consultar os padrões antes de criar variantes.
- Início usa `landing.html` e `landing.js`. O conteúdo tem largura máxima de 1440 px.
- Fichas Municipais usa `ficha.html`, `ficha.js` e `ficha.css`. O menu identifica a aba como Municípios.
- Regiões usa `regioes.html`, `regioes.js`, `economia_regional.js` e `redes_subaba.js`.
- As subabas regionais são Diagnóstico, Comparativo Regional e Redes & Aderência.
- UFs usa `ufs.html`, `ufs.js` e `css/ufs.css`, importado por `style.css`. O comparativo aceita até três UFs em cinco eixos. Usar as séries de IDEB da rede total e distinguir falta de registro de zero. Não inferir CAPAG nem substituir investimentos liquidados por despesas de capital empenhadas.
- Na aba UFs, o celular prioriza os quatro destaques, mantém a primeira coluna e o cabeçalho da matriz durante a rolagem e reserva espaço para a assistente. O gráfico de desocupação tem escala independente do IDEB. Destaques da matriz exigem períodos iguais entre os valores presentes.
- Programas usa `tematicas.html` e `programa.js`. Manter `AURORA_ENABLE_PROGRAMAS` ativo no menu e no Início.
- Mapas usa `mapas.html`, `mapas.js`, `mapas.css` e `redes.js`. Brasil compara UFs.
- Em PE há Geral com 13 regionalizações, Indicadores, Desenvolvimento Regional, Redes com seis lentes e Habitação.
- Preservar `abrirAbaMapasComRecorte`, `#mapas_ranking_panel` e o painel municipal.
- Programas e Mapas compartilham `habitacao_h3.js` e `habitacao_h3.css` para renda e proximidade.
- Gastos Estaduais usa `gastos_estaduais.html` e `gastos_estaduais.js`. O Banner Bento precede quatro KPIs.
- Os KPIs mostram total liquidado, regionalização no painel, credores atendidos e municípios beneficiados.
- Gastos reúne modalidades, emendas inclusive 90, fontes agregadas com 12 destaques e recorte temático.
- A série histórica, o mapa municipal de 410 px, o efeito econômico e a tabela analítica completam a aba.
- O menu também inclui NTs, Metadados e Nosso Time em `nts.html`, `metadados.html` e `sobre.html`.

## Decisões e Armadilhas Resolvidas

### Início e navegação

- Manter Hub SEPLAG no cabeçalho ou menu móvel. “Ver módulos” transfere o foco a `#landing_modules` sem mudar a rota.
- Em `#aba_inicio.active`, reservar espaço para assistente e retorno ao topo no cabeçalho a partir de 992 px e na faixa inferior abaixo disso.
- A busca conserva o foco com `aria-activedescendant`. Enter aciona a sugestão selecionada.
- Abaixo de 375 px, separar campo, sugestões e botão. Permitir quebra de linha em selos e datas.
- Os indicadores usam uma coluna até 374 px, duas de 375 a 1023 px e quatro a partir de 1024 px.
- Exibir o ano real de cada indicador estadual. Tratar carga, falha, disponibilidade parcial e nova tentativa.
- O guia por perfil usa `details`. Limitar `.aurora-nav-card` a três por linha e aproveitar o espaço restante para o assistente.

### Fichas Municipais

- Identificação e resumo precedem perfil e mapas. O perfil abre expandido.
- Os títulos `sec_*` em `#ficha_bloco_secoes_detalhadas` delimitam 13 painéis. Recolher preserva a largura dos gráficos.
- Usar `rolarParaSecaoFicha` para abrir o destino dos atalhos e manter o seletor municipal na barra fixa.
- KPIs usam cinco linhas, duas colunas de 576 a 1099 px e ações de 44 px no toque. Identificar ações por indicador.
- Usar `numeroFichaBR` e `numeroRegional` apenas na exibição. Variação zero é neutra.
- Conferir `natureza` com `unidadeIndicadorMun` em `kpi_estetica_modal.js`. Distinguir habitantes de nascidos vivos.
- Converter a proporção de `pre_natal` em percentual na apresentação. Distinguir ausência de cobertura de fibra de valor zero.
- Abaixo de 992 px, recolher legendas e painel de camadas. Preservar tela cheia nos dois mapas.
- No Mapa Multidimensional, toque consulta e “Abrir ficha” confirma a troca. O clique de mouse seleciona diretamente.
- Abaixo de 768 px, repetir o município junto a cada valor comparado. Mostrar todos os empates e indicar menos de dois valores válidos.
- Adaptar raio e rótulos do radar ECharts ao contêiner, inclusive em 320 e 390 px.
- O menu de PDF oferece resumo, relatório completo e visualização atual. Restaurar o estado dos painéis após imprimir.

### Regiões

- `#rd_scrollspy_nav` aceita busca sem acentos. Associar os filtros aos rótulos e manter o foco visível.
- `#rd_visao_geral` usa quatro `.kpi-compact` em uma, duas ou quatro colunas conforme a largura.
- Iniciar KPIs, resumo e indicadores abertos. Os quatro painéis econômicos começam recolhidos.
- Exibir destinos detalhados apenas para RDs. As seções `#sec_cluster0` e `#sec_matriz_rd` foram removidas.
- Calcular participação da população de 2026 e do PIB com referência de PE do mesmo ano em `/api/ufs/data?uf=PE`.
- Omitir o percentual sem denominador. Evitar repetir fibra ao substituir IBC ausente e exigir total para a linha de empresas.
- Usar `/api/regioes/resumo` no diagnóstico. A substituição por `/api/regioes/data` foi exclusiva de simulação.
- `consultarPainelRD` e `estadoPainelRD` descartam respostas atrasadas. Diferenciar ausência, erro e carga por painel.
- Em Redes até 991 px, fixar o nome e manter rótulos e ordenação vinculados aos cabeçalhos.
- O PDF resumido reúne KPIs e síntese. O completo aguarda a economia e inclui painéis recolhidos.
- Bloquear PDF sem dados essenciais. Comparativo e Redes oferecem apenas a visualização atual.

### Programas, Mapas e Gastos Estaduais

- Em Programas, usar “Morar Bem PE” e “PERPART / REURB”. Manter até quatro KPIs por linha.
- A consulta `/api/habitacao/h3?parte=resumo` reúne pontos, municípios, quintis e cobertura disponível por fonte.
- A partir do zoom 10, carregar `parte=hexagonos` e a geometria. Aceitar a resposta completa do servidor anterior.
- Compartilhar o índice espacial entre mapas e reaproveitar a área carregada em cada um enquanto cobrir a vista.
- Manter contornos municipais sobre a malha, ocultar Habitação em Brasil e descartar respostas de seleções anteriores.
- Mostrar nova tentativa nas falhas. Distinguir células sem população de células habitadas sem renda disponível.
- Clique e toque priorizam o local sobre a célula. Fechar detalhes sem disparar a seleção municipal subjacente.
- Obter o limite estadual de Q1 e os totais por fonte da API. Contar locais distintos após aplicar o cenário.
- Barras e indicadores seguem cenário e recorte. Índice 1 indica participações iguais de locais e população.
- Em Q1, calcular a parcela sem local próximo por `pop_sem_proximidade / populacao` com denominador positivo.
- Proximidade considera a célula e suas vizinhas. Renda descreve o entorno e proximidade não comprova atendimento.
- O ranking municipal tem filtro próprio de municípios com local. Ao selecionar, trazer o mapa à vista com zoom mínimo de 10,5.
- Em Gastos, preservar Nota de Escopo e Nota Metodológica. A barra de filtros usa nível 1035 e o menu 1055.
- O mapa alterna gasto total e por habitante e mostra emendas na consulta. Usar `fonte_agregada` no agrupamento de fontes.

## Pendências Atuais

### Cobertura da auditoria $hallmark (2026-12-21)

- Início | desktop/mobile | auditada sem pendência | P0–P3 concluídos em busca, contraste, grade, datas e estados de erro.
- Fichas Municipais | desktop/mobile | auditada sem pendência | P0–P3 concluídos em mapas, controles, unidades, comparativo e impressão no escopo testado.
- Regiões | desktop/mobile | auditada sem pendência | P0–P3 concluídos em filtros, painéis, respostas atrasadas, tabelas de Redes e PDFs.
- Programas | desktop/mobile | parcial | revisão de Habitação fora do $hallmark, com ajustes de toque, legenda e ranking. Demais pautas sem auditoria.
- Mapas | desktop/mobile | parcial | revisão de Habitação fora do $hallmark, com ajustes de camadas, troca PE/UFs e zoom. Demais modos sem auditoria.
- UFs | desktop/mobile | P0–P2 implementados | Edge com templates em memória e respostas simuladas com dados locais. Verificados painel, IPCA, nome longo, duas e três UFs, gráficos, matriz e capa em mídia de impressão. Revalidar rankings com API real e paginação do PDF.
- Gastos Estaduais | desktop/mobile | P0–P2 implementados, revalidação final pendente | O seletor aberto sobe com `:has(> .dropdown-menu.show)`. Ano e recorte permanecem visíveis, filtros secundários têm contagem e os atalhos móveis vêm de `data-gastos-spy`. Repetir a medição do painel após o ajuste das ações dos cartões e atualizar os dois JPEGs. Ver `docs/audit/hallmark_ui_20261221.md`.
- NTs | desktop/mobile | P0–P2 validados em 1280 × 800 e 390 × 844 com API simulada | Categorias sincronizadas entre botões e seletor nativo, título integral e alvos móveis de 44 px em `css/nts.css`. Conferir as publicações servidas após a atualização do compilador.
- Metadados | desktop/mobile | P0–P2 validados com API simulada | O renderizador ativo em `www/js/app.js` mantém filtros e paginação fora da rolagem do DataTables. A primeira coluna fixa abre o modal por botão e recupera o foco ao fechar. Estilos em `www/css/metadados.css`. Revalidar impressão e fórmulas longas no ambiente servido.
- Nosso Time | desktop/mobile sem avaliação | não auditada | sem achados registrados.

### Validação e continuidade

- Os estados acima se limitam à auditoria visual desta sessão. Houve testes com templates em memória e celular emulado.
- Revalidar a versão servida pelo ambiente atualizado e conferir mapas e nomes longos em aparelho físico.
- Nas Fichas, conferir a restauração da página e do tamanho ao imprimir uma tabela paginada real. O teste usou tabela temporária.
- Antes de validar REGIC, conferir a compatibilidade de `origem_lat` com o executável que sinalizou falha no pré-cálculo.
- Em Habitação, validar as respostas separadas e a invalidação do cache no novo binário. A separação foi simulada com dados locais.
- Aguardar a avaliação do `aurora-etl` sobre consulta espacial ou tiles. A primeira aproximação ainda baixa a geometria estadual completa.
- Em Programas, avaliar a migração opcional dos KPIs legados de três blocos para cinco linhas.
- Em `#sec_gastos_tematico`, confirmar SEE, SES e Demais Temas além de SECULT, SETUR, SECTI e SEDUH.
- A publicação da imagem atualizada permanece a cargo da equipe, preservando o volume de dados.

## Referências/Princípios de Design

- Preservar o gradiente original do Início e do comparativo municipal `linear-gradient(135deg, #ff5a26 0%, #ea580c 55%, #c2410c 100%)`.
- Manter a ordem CONDEPE, SEPLAG e Governo de Pernambuco, inclusive na segunda linha móvel. Usar `logos/logo_condepe_colorida.svg`.
- Consultar `.agents/skills/aurora-municipios/references/ui-padrao.md` para tokens, linguagem institucional, MapLibre e seletores.
- Reutilizar Banner Bento, KPI de cinco linhas, Info Card e Combo Card. Limitar Info e Combo a três por linha.
- Usar ordenação numérica nas tabelas e CSV para Excel em pt-BR com BOM UTF-8, ponto e vírgula e vírgula decimal.
- Consultar por assunto `docs/design/brand-core.md` e `docs/design/inventario-icones.md`. Manter foco visível e respeitar movimento reduzido.
- Ver `CHANGELOG.md` de 19 a 21/12/2026 para as etapas P0–P3, larguras verificadas e limites das simulações.
