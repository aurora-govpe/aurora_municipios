# Aurora · Cabeçalho e menu de navegação

Hallmark Lite · 21/12/2026 · **Pendências após validação — P0 0 · P1 0 · P2 0**

## Validação após as correções

| Indicador | Desktop 1280 × 800 | Mobile 390 × 844 |
|---|---:|---:|
| Menu aberto no Início | 215 × 359 px | 215 × 532 px |
| Destinos com seleção única pelo menu e pelo hash | 10/10 | 10/10 |
| Contraste do seletor e do destino atual | 5,61∶1 | 5,61∶1 |
| Alvos móveis abaixo de 44 × 44 px no Início | — | 13 → 0 |
| Excesso horizontal em html, body e main | 0 px | 0 px |
| Cortes / itens encobertos / falhas de foco detectadas | 0 / 0 / 0 | 0 / 0 / 0 |
| Erros de console / rede | 0 / 0 | 0 / 0 |

Enter em Gastos Estaduais e Esc devolveram o foco ao seletor. Seta para baixo alcançou Início. A altura do seletor permaneceu constante ao trocar de destino. O Hub Seplag móvel passou a 44 px. O gradiente e a sequência das três marcas foram preservados. O alerta de contraste restante corresponde ao logotipo.

O sloplint estático sinalizou cores institucionais, transição do Hub e tipografia do título do menu. A triagem não identificou outro problema funcional. O Playwright executou duas sessões com a navegação isolada descrita abaixo, incluindo o tratamento do hash. Os dois JPEGs foram atualizados sem inspeção no chat.

## Auditoria inicial · P0 0 · P1 4 · P2 1

## P0 — Nenhum bloqueio reproduzido

| Menu aberto no Início | Desktop 1280 × 800 | Mobile 390 × 844 |
|---|---:|---:|
| Largura de conteúdo e largura disponível em html, body e main | 1280 / 1280 px | 390 / 390 px |
| Menu | 215 × 359 px | 215 × 400 px |
| Itens encobertos / elementos fora da largura / cortes detectados | 0 / 0 / 0 | 0 / 0 / 0 |
| Símbolo SVG sem corte | 26 × 26 px | 22 × 22 px |
| Erros de console / rede | 0 / 0 | 0 / 0 |

O rótulo Gastos Estaduais coube nas duas larguras. O dropdown (z-index 99999) está dentro do cabeçalho (1040). O acionador da assistente usa 9998. Nenhum centro de item estava bloqueado. Não havia modal ou barra sticky adicional ativa.

## P1 — Acessibilidade e interação

1. **Corrigir 13 alvos de toque no mobile.** No Início, a marca que retorna à página inicial mede 32 px de altura, o seletor 30 px e os dez destinos e o link Hub Seplag 32 px cada. NTs, Metadados e Sobre ampliam os botões para 44 px, mas o link continua com 32 px. Em `www/css/core.css`, aplicar o mínimo de 44 × 44 px aos botões e links do cabeçalho no celular. Conferir os 13 controles nos dez estados e garantir que o último item continue alcançável.
2. **Aumentar o contraste do seletor e do destino ativo.** Texto branco sobre #FF5A26 resulta em 3,11∶1 no item selecionado em todas as abas e no seletor em sete. No seletor, NTs e Metadados atingem 5,18∶1 e Sobre 5,61∶1. Em `templates/base.html:73–80` e `www/css/core.css`, usar o texto escuro Aurora sobre o laranja, inclusive nos ícones. Validar pelo menos 4,5∶1 para texto normal nos dois controles, sem mudar o logotipo.
3. **Manter o foco após selecionar um destino.** Nas duas resoluções, Enter em Gastos Estaduais atualizou o hash e o rótulo, mas o foco passou para `body`. Seta para baixo e Esc funcionaram, inclusive o retorno ao seletor por Esc. Em `www/js/app.js`, ao concluir a seleção pelo menu, levar o foco ao título do conteúdo ou devolvê-lo ao seletor. Confirmar foco visível e sequência previsível com Tab.
4. **Informar a página atual às tecnologias assistivas.** Nenhum item no menu aberto apresentou `aria-current`. Em `www/js/app.js:314–342`, sincronizar `aria-current="page"` com a classe de seleção e remover o atributo do destino anterior. Exigir exatamente um item atual, inclusive na entrada por URL.

## P2 — Estabilizar a aparência ao trocar de aba

1. **Centralizar os estilos compartilhados.** No celular, o seletor alterna entre 30 e 44 px e o fundo muda conforme a aba. Consolidar as regras de `www/css/nts.css`, `metadados.css` e `sobre.css` no cabeçalho de `www/css/core.css`. Manter altura e cores constantes, permitindo que a largura acompanhe o rótulo. Preservar o gradiente de 135° de #F59E0B a #FF5A26, a sequência CONDEPE → SEPLAG Pernambuco → Governo de Pernambuco e o Hub Seplag no cabeçalho desktop e no menu móvel.

## Escopo da verificação

Sloplint estático e Playwright no Edge em sessões separadas. O teste usou o template do Início, o cabeçalho compartilhado, Bootstrap e o trecho de navegação que troca a aba, o hash e a seleção. Os outros módulos foram representados por painéis vazios com seus identificadores. A medição de foco cobre o menu isolado, sem os inicializadores de cada destino. Dois JPEGs do menu aberto foram salvos para revisão humana, sem leitura no chat.
