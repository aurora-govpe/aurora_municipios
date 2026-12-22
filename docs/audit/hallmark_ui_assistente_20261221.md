# Aurora · Assistente de Dados

Hallmark Lite · 21/12/2026 · **7 ajustes implementados · 0 P0, 0 P1 e 0 P2 reproduzidos no DOM após a correção**

## Validação após a implementação

| Medição | 1280 × 800 | 390 × 844 |
|---|---:|---:|
| Painel aberto | 540 × 500 | 358 × 600 |
| Opções de navegação encobertas | 0 | 6 → 0 |
| Controles móveis abaixo de 44 × 44 px | — | 8 → 0 |
| Excesso horizontal do histórico com tabela, URL e código | 0 px | 0 px |
| Excesso horizontal em html, body e main | 0 px | 0 px |
| Elementos fora da tela / falhas de foco visível detectadas | 0 / 0 | 0 / 0 |
| Transição com movimento reduzido | 0 ms | 0 ms |
| Erros de console / rede | 0 / 0 | 0 / 0 |

Nas duas sessões, Shift+Tab ignorou o painel fechado. Esc e o botão de fechar devolveram o foco ao acionador. A conversa permaneceu após reabrir. No celular, abrir o menu recolheu a assistente e manteve o foco na navegação. A tabela e o código rolaram dentro da resposta. O contraste da mensagem passou a 5,61∶1 e o do texto de exemplo a 4,76∶1.

O histórico expõe `role="log"` e `aria-live="polite"`. A confirmação de um único anúncio por resposta requer leitor de tela. A simulação local não cobre a API real, o teclado virtual nem modais externos. O sloplint sinalizou transições, ampliação e cores literais. A checagem do DOM confirmou redução de movimento, contraste, gradiente e ordem das marcas. Dois JPEGs foram salvos para revisão humana, sem leitura no chat.

## Auditoria inicial · 3 P0 · 3 P1 · 1 P2

## P0 — Corrigir primeiro

1. **Menu encoberto no celular.** Com a assistente aberta, abrir o seletor de abas em 390 × 844 faz seis botões receberem o toque no painel em vez do menu, conforme teste no centro de cada botão. O dropdown (99999) está dentro do cabeçalho (1040), atrás do painel (9999) e do acionador (9998). Sem interseção no desktop. Em `templates/base.html:181` e `www/js/app.js:76`, coordenar os dois componentes para recolher o painel ao abrir o menu no celular, preservando a conversa e o foco na navegação. Verificar todos os destinos por toque.
2. **Foco invisível com o painel fechado.** Nas duas larguras, Shift+Tab a partir do acionador alcança um botão de largura visual zero. Esc deixa o foco no campo de largura zero. Em `templates/base.html:181` e `www/js/app.js:76–89,156–168`, iniciar o painel com `inert`, remover o atributo ao abrir e devolver o foco ao acionador ao fechar por Esc ou pelo botão. Cancelar o foco agendado se o painel fechar rapidamente. Confirmar que Tab e Shift+Tab pulam todos os controles ocultos.
3. **Rolagem horizontal em todo o histórico.** Uma resposta Markdown de cinco colunas excedeu a área de mensagens em 96 px no celular e 0 px no desktop. Após enviar uma URL de 130 caracteres, o excesso passou a 593 px e 439 px, respectivamente. Em `www/js/app.js:100–140`, permitir quebra de palavras longas nos balões, limitar a largura dos filhos flexíveis e reservar rolagem local para tabelas e blocos de código. Validar que apenas esses blocos rolam lateralmente e que o histórico continua com excesso de 0 px.

## P1 — Acessibilidade e leitura

1. **Oito alvos móveis abaixo de 44 × 44 px.** Limpar mede 24 × 28, fechar 24 × 36, as quatro sugestões têm 26 px de altura, o campo mede 276 × 38 e enviar 40 × 40. Em `templates/base.html:182–215`, ampliar as áreas interativas mantendo ícones e cápsulas. Garantir que as sugestões possam rolar quando necessário e que o campo permaneça acessível.
2. **Contraste do texto.** A mensagem enviada usa branco sobre #FF5A26 (3,11∶1) e o texto de exemplo do campo usa #9CA3AF sobre branco (2,54∶1). Em `www/js/app.js:102–105` e `templates/base.html:212`, usar o tom escuro Aurora sobre o laranja e um cinza mais escuro no campo. Exigir pelo menos 4,5∶1 nos dois estados.
3. **Respostas sem região de anúncio.** O histórico em `templates/base.html:199` não declara `role` nem `aria-live`. Usar um registro nomeado com `role="log"` e anúncios educados de novas mensagens. Verificar com leitor de tela que cada resposta é anunciada uma vez, sem reler o histórico nem deslocar o foco. O teste atual verificou apenas o DOM.

## P2 — Movimento

1. **A animação continua com movimento reduzido.** O painel mantém transição de 300 ms nas duas resoluções. Em `templates/base.html:181,213,221–222` e `www/css/core.css`, desativar transições e ampliações ao passar o ponteiro quando `prefers-reduced-motion: reduce` estiver ativo. Manter os estados aberto e fechado e a identidade do botão.

## Escopo e controles

Sloplint estático sem renderização e duas sessões independentes de Playwright no Edge, com o componente local sobre a aba Sobre. Respostas simuladas em memória. A API real, o teclado virtual do celular e a interação com modais externos ficaram fora do teste. JPEGs de abertura salvos apenas para inspeção humana.

| Medição | 1280 × 800 | 390 × 844 |
|---|---:|---:|
| Painel aberto | 540 × 500 | 358 × 500 |
| Excesso horizontal em html, body e main | 0 px | 0 px |
| Elementos da assistente fora da tela na abertura | 0 | 0 |
| Erros de console / rede | 0 / 0 | 0 / 0 |

Sugestão, envio por Enter e limpeza funcionaram na simulação. Nenhuma barra sticky interna ou gráfico cortado na abertura. Preservar o gradiente do cabeçalho de 135° (#F59E0B a #FF5A26), a ordem CONDEPE → SEPLAG Pernambuco → Governo de Pernambuco e o símbolo da Aurora.
