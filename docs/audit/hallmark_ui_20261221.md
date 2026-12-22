# Gastos Estaduais — validação final com Hallmark Lite

**Nenhuma pendência P0, P1 ou P2 confirmada no escopo medido.** Duas sessões independentes de Playwright no Edge, com templates locais e respostas parciais da API simuladas a partir dos dados locais. Capturas reservadas à inspeção humana, sem leitura das imagens.

## P0 — Sobreposição e transbordamento

- Os cinco menus passaram no teste do centro dos alvos visíveis com `elementFromPoint`. Nenhuma interceptação entre 43 alvos no desktop e 33 no celular. O menu aberto ficou na camada 1055 e a guia fixa na 1020.
- Em 1280 × 800 e 390 × 844, a largura rolável coincidiu com a disponível em `html`, `body` e `main`. O excesso intermediário de 2 px desapareceu. No celular, os 14 elementos além do limite lateral estão contidos nas tabelas com rolagem própria.
- Nenhum erro de console, de JavaScript ou de rede nas sessões simuladas.

## P1 — Toque, leitura e acesso aos indicadores

- Os cinco filtros móveis passaram de 24 para 44 px de altura. Nenhum alvo visível abaixo de 44 × 44 px na tela inicial móvel. A triagem de foco não sinalizou ausência de contorno ou sombra em 33 controles no desktop e 19 no celular.
- No celular, a barra de filtros passou de 439 para 192 px e o primeiro grupo de indicadores passou de y=1183 para y=380. No desktop, a barra mediu 161 px e os indicadores começaram em y=578. Não houve corte horizontal detectado nos indicadores.
- A primeira coluna permaneceu fixa nas duas tabelas. O aviso de rolagem apareceu somente no celular. O detalhamento móvel ocupou 469 px em uma área de 324 px.
- O único contraste sinalizado foi o nome Aurora na marca institucional (3,11 para 1), preservado como identidade gráfica. A triagem não sinalizou o rótulo do período anterior.
- Com uma opção por código de modalidade, selecionar um item exibiu 1 e limpar removeu a contagem. A simulação inicial continha três opções com o mesmo código, resultando em 3. A validação não comprova a unicidade das opções na API em produção.

## P2 — Atalhos e identidade

- O seletor móvel oferece oito seções. O recorte temático parou 12 px abaixo da guia. O gradiente do sol permaneceu a 135° de âmbar para laranja, com CONDEPE, SEPLAG e Governo de Pernambuco nessa ordem.
- O SVG visível ficou dentro da tela nos dois tamanhos. Não havia modal aberto nem gráficos em canvas com séries carregadas na simulação. Esses estados e a integração com a API real permanecem fora da validação.
- O JavaScript passou em `node --check`. O Hallmark estático sem renderização registrou zero falhas e dois avisos sobre classes da paleta existente e aspas da diretiva Go.

Capturas JPEG de viewport, qualidade 70 e escala 1 em [desktop](screenshots/gastos_estaduais_1280x800.jpg) e [celular](screenshots/gastos_estaduais_390x844.jpg).
