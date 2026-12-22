# Metadados — auditoria Hallmark Lite

**Validação após a implementação — 0 P0, 0 P1 e 0 P2 pendentes no escopo medido.** Os sete achados originais estão preservados abaixo para comparação.

| Medida final | Desktop 1280 × 800 | Celular 390 × 844 |
|---|---:|---:|
| Excesso horizontal em html, body e main | 0 px | 0 px |
| Elementos fora da tela sem rolagem própria | 0 | 0 |
| Área disponível / largura da tabela | 1182 / 1182 px | 340 / 864 px |
| Início da tabela antes e depois | 290 → 278 px | 380 → 353 px |
| Controles menores que 44 × 44 px | Critério móvel | 0 de 43 |
| Erros de console e de rede | 0 | 0 |

### P0 — Acesso e navegação

- A faixa de selos respeita a largura disponível. A busca móvel ocupa 261 px e termina em x=365, na borda interna do painel. A paginação usa 340 dos 340 px disponíveis. A busca vazia de resultados, a restauração dos 329 registros e a ida à segunda página passaram em ambos os tamanhos.
- Os 15 indicadores da primeira página são botões. Enter e espaço abriram o primeiro indicador, Escape fechou o modal e o foco retornou ao acionador nas duas sessões.

### P1 — Leitura e toque

- Após 500 px de rolagem interna no celular, o cabeçalho da primeira coluna manteve x=25. O indicador e a busca não se deslocaram. Os 168 elementos além do limite lateral pertencem à tabela rolável. A dica de rolagem só apareceu no celular.
- O botão de fechar mede 44 × 44 px no celular e recebeu o toque simulado no centro. O modal permaneceu acima do fundo (1055 e 1050). A primeira fórmula coube nos 228 px disponíveis no celular e 654 px no desktop.
- A triagem de contraste sinalizou apenas o nome Aurora na marca, mantido na cor institucional. Nenhum controle focável testado ficou simultaneamente sem contorno e sem sombra. O sol e a ordem das três marcas foram preservados.

### P2 — Hierarquia e limites da validação

- O catálogo ganhou 27 px de espaço vertical no celular. A primeira tela mostra integralmente as colunas Indicador e Subdimensão. O desktop manteve as seis colunas visíveis.
- Duas sessões finais de Playwright no Edge, com API simulada a partir do JSON local. A simulação não cobre a API em execução, a impressão final ou todas as fórmulas. Os JPEGs vinculados ao fim deste relatório foram atualizados sem leitura no chat.
- O Hallmark Lite estático registrou 4 FAIL, 2 REFLEX e 3 WARN. Os alertas de assinatura, recorte global, selo de natureza e foco no template isolado foram avaliados à luz do sistema existente e dos estilos carregados separadamente. A validação no DOM confirmou largura e retorno de foco. O JavaScript passou em `node --check`.

## Auditoria inicial — 3 P0, 3 P1 e 1 P2

## P0 — Acesso e conteúdo cortado

1. **Cabeçalho excede a largura do celular.** Em 390 × 844, o conteúdo de `main` mede 405 px. A linha de selos leva o contador até x=405 e alarga também título e descrição. Há cinco elementos além da tela fora da tabela. Permitir quebra dos selos e reduzir a largura mínima do bloco de texto. Aceite — contador completo e largura rolável de 390 px, sem mascarar o excesso no contêiner global. Ver `templates/metadados.html:4–14`.

2. **Busca e paginação ficam cortadas no celular.** O DataTables monta os controles dentro da mesma área rolável da tabela. Ela vai de x=49 a x=341, mas o campo de busca de 360 px vai de x=132 a x=492. Cerca de 151 px do campo ficam fora da área visível inicialmente. A paginação exige 346 px em 280 disponíveis. Separar os controles da rolagem das colunas, adaptar a busca à largura interna e compactar a paginação. Aceite — manter os controles por inteiro na tela tanto no início quanto no fim da rolagem horizontal. Ver `templates/metadados.html:21–22` e `www/js/app.js:1257–1263`.

3. **O teclado não alcança a ação de abrir o indicador.** Os 15 nomes da primeira página usam `div` com clique, sem papel de botão e com `tabIndex=-1`. O modal abriu por clique e fechou com Escape, mas o foco voltou ao corpo da página nas duas resoluções. Usar botão nativo com o nome do indicador, preservar a aparência de link e devolver o foco ao acionador ao fechar. Aceite — abrir com Enter e espaço, fechar com Escape e continuar na mesma linha. Ver `www/js/app.js:1270–1280` e `www/js/ficha.js:8136–8219`.

## P1 — Leitura e toque

1. **Identificação das linhas durante a rolagem.** No desktop, as seis colunas cabem em 1134 px. No celular, a tabela ocupa 847 px em 292 disponíveis. Só “Subdimensão” aparece integralmente. O primeiro nome clicável já ultrapassa o limite direito da área em 46 px. Priorizar o indicador na primeira coluna e manter sua identificação visível ao consultar fonte ou limiar. Em telas estreitas, considerar detalhes expansíveis por linha. Sinalizar a rolagem apenas quando necessária. Ver `www/js/app.js:1263–1320`.

2. **Alvos pequenos.** No celular, 16 dos 32 controles medidos na tela inicial ficaram abaixo de 44 × 44 px, incluindo dois do cabeçalho compartilhado. O seletor de quantidade mede 31 px de altura, a busca 38 px, o botão superior da aba 31 px e alguns links 20 px. O botão de fechar o modal mede 32 × 32 px. Ampliar as áreas acionáveis para pelo menos 44 × 44 px, mantendo os ícones proporcionais. Medir novamente incluindo os nomes dos indicadores quando virarem botões. Ver `templates/metadados.html:14–22,36` e `www/js/app.js:1304–1313`.

3. **Contraste dos valores ausentes.** A triagem sinalizou 13 textos por resolução, incluindo elementos globais. “Não especificado” atingiu cerca de 2,56 para 1 sobre fundo claro. Usar um cinza mais escuro da paleta Aurora, com meta de 4,5 para 1 nas linhas normais e alternadas. Preservar a distinção entre ausência de limiar e valor zero. Ver `www/js/app.js:1320`.

## P2 — Hierarquia

1. **Dar mais espaço à consulta.** A tabela começa em y=380 de 844 px no celular e y=290 de 800 px no desktop. Depois de corrigir os controles, aproximar busca e resultados, reduzindo os recuos do painel móvel. Manter o contador, a descrição e a impressão disponíveis. Preservar Jost, o sol em gradiente âmbar e laranja a 135° e as marcas na ordem CONDEPE, SEPLAG e Governo de Pernambuco. Ver `templates/metadados.html:4–22`.

## Evidência e limites

- Sessões independentes de Playwright no Edge em 1280 × 800 e 390 × 844. Template e scripts do projeto em memória. Resposta da API simulada com o dicionário municipal local deduplicado por código, com 329 indicadores e 15 linhas por página. Nenhum código alterado.
- A busca sem correspondência retornou zero resultados. Limpar a busca restaurou os 329 registros. No desktop, nenhum excesso horizontal. No celular, `html` e `body` permaneceram em 390 px. Dos 195 elementos além da largura inicial, 190 estavam contidos na área rolável da tabela.
- No primeiro indicador, o modal ficou acima do fundo (1055 contra 1050) e o botão de fechar recebeu o clique no centro. O conteúdo ocupou 800 px no desktop e 374 px no celular, sem excesso. A primeira fórmula coube em 654 e 228 px, respectivamente. Não foram conferidas todas as fórmulas nem a impressão.
- Sem erros de rede ou de console após carregar a dependência compartilhada do modal. A triagem não detectou ausência simultânea de contorno e sombra nos controles focáveis. Os SVGs do cabeçalho ficaram dentro da tela. Nenhum gráfico em canvas ou barra fixa da aba exigiu correção nos estados medidos.
- O verificador estático do template registrou 5 FAIL, 2 REFLEX e 3 WARN. Alertas de estilos compartilhados, convenções da marca e regras para páginas promocionais não foram contados como defeitos sem evidência no DOM.
- [Desktop](screenshots/metadados_1280x800.jpg) e [celular](screenshots/metadados_390x844.jpg). Dois JPEGs de viewport, qualidade 70 e escala 1, gravados para inspeção humana sem leitura das imagens no chat.
