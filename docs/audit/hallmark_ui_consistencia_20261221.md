# Aurora · Consistência visual entre as dez abas

21/12/2026 · Hallmark Lite · **Pendências reproduzidas na verificação final dos templates — P0 0 · P1 0 · P2 0**

## Resultado após a implementação

Foram verificadas as dez abas em 20 contextos independentes do Edge. Os cinco problemas da auditoria inicial deixaram de aparecer nas medições abaixo.

| Verificação | Desktop 1280 × 800 | Mobile 390 × 844 |
|---|---:|---:|
| Excesso horizontal em html, body e main | 0 px | 0 px |
| Elementos fora da largura sem contenção | 0 | 0 |
| Controles móveis sinalizados abaixo de 44 × 44 px | — | 58 → 0 |
| Contraste dos controles selecionados em laranja | 5,61∶1 | 5,61∶1 |
| Títulos de Programas, NTs, Metadados e Sobre | Jost 900, 24 px | Jost 900, 20 px |
| Recuo dos quatro títulos, de Regiões e de Gastos Estaduais | 24 px | 16 px |
| Erros de console / rede | 0 / 0 | 0 / 0 |

Em Mapas, o limite inferior da área rolável ficou em 780 px e o botão da assistente começou em 790 px. Após rolar cada uma das seis linhas de camadas até a borda inferior, o centro dos seis seletores continuou acionável. O teste de tamanho considerou botões, links, seletores, áreas de texto e controles de expansão visíveis. As caixas de seleção de camadas usam a linha de rótulo como área de toque.

O cabeçalho manteve o gradiente e a ordem das marcas nas 20 sessões. Não houve nova falha de foco detectada. O sloplint estático ainda sinaliza padrões dos templates e estilos, incluindo utilitários e cores literais. A contagem acima refere-se aos cinco achados priorizados, sem certificar o conteúdo gerado pelas APIs. Dois JPEGs de Programas foram atualizados para revisão humana.

## Auditoria inicial · P0 0 · P1 3 · P2 2

## P0 — Nenhuma quebra bloqueante confirmada

Nas 20 combinações de aba e resolução, o excesso horizontal em html, body e main foi de 0 px. Nenhum elemento ultrapassou a largura útil sem contenção. Não houve erros de console ou rede nas sessões concluídas. O conflito em Mapas ficou em P1 porque a linha associada ao controle ainda permite acioná-lo.

## P1 — Acesso aos controles e legibilidade

**1. Separar o botão da assistente dos controles em Mapas.** Em 390 × 844, com o painel de camadas expandido, o centro do seletor de comunidades quilombolas (353, 806) recebeu o botão da assistente no teste de toque. O centro do rótulo continuou acessível. O controle mede 16 × 16 px e a linha associada mede 356 × 59 px. Em `templates/mapas.html:154–162` e `www/css/mapas.css`, reposicionar o acionador enquanto o painel estiver aberto ou reservar uma faixa livre para ele. Verificar o toque direto nos seletores, inclusive após rolar o painel.

**2. Aplicar aos controles internos o mínimo móvel de 44 × 44 px já usado no menu.** A triagem abaixo conta controles nativos habilitados com caixa de layout, inclusive abaixo da dobra. Em Mapas foram excluídos sete inputs pequenos para evitar contar duas vezes controles com rótulo acionável. Validar a área efetiva depois de inicializar os filtros.

| Aba | Alvos móveis sinalizados | Exemplo ou referência |
|---|---:|---|
| Início | 4 | Atalhos de módulos com 38 px de altura em `templates/landing.html:237–270` |
| UFs | 0 | Manter o mínimo móvel |
| Regiões | 2 | Seletores de agrupamento e região |
| Municípios | 22 | Ficha e Comparação com 26 px em `templates/ficha.html:22` |
| Mapas | 18 | Botão do painel com 26 px e recorte com 31 px |
| Gastos Estaduais | 0 | A área de rolagem com tabindex não é botão |
| Programas | 12 | Painel executivo com 26 px e Obras com 34 px |
| NTs | 0 | Estado inicial |
| Metadados | 0 | Estado inicial |
| Sobre | 0 | Estado inicial |

Priorizar as barras de Mapas, Municípios e Programas. Aumentar a área clicável sem ampliar os ícones. Permitir quebra de linha nos grupos e confirmar ausência de rolagem horizontal da página.

**3. Uniformizar o contraste dos estados selecionados.** Nos dois tamanhos, texto branco sobre o laranja alcançou 3,11∶1 em Diagnóstico de Regiões, Ficha de Municípios, Geral de Mapas e no controle de cozinhas de Programas. Conferir `templates/regioes.html:21`, `ficha.html:22`, `mapas.html:35` e `tematicas.html:338`. Aplicar o mesmo par do menu, texto Aurora escuro sobre o laranja institucional (5,61∶1). Exigir 4,5∶1 para texto normal, inclusive no botão móvel do painel de Mapas (4,37∶1). Preservar o logotipo e o gradiente.

## P2 — Hierarquia e alinhamento

**1. Aproximar os títulos de páginas de consulta.** NTs e Metadados usam Jost 24 px no desktop e 20 px no celular com peso 900. Sobre mantém 24 px e peso 700. Programas mantém 24 px e peso 900. Usar uma regra comum de título responsivo para essas quatro páginas e conferir a quebra dos nomes longos. Preservar a hierarquia própria da abertura do Início e do painel compacto de Mapas.

**2. Alinhar os recuos móveis.** No desktop, os títulos de Regiões, Gastos Estaduais, Programas, NTs, Metadados e Sobre começam em 24 px. No celular, Metadados começa em 12 px, Regiões, Gastos e NTs em 16 px e Programas e Sobre em 24 px. Adotar 16 px como referência móvel nesses títulos e alinhar os filtros adjacentes. Manter espaço para brasões e ícones onde existirem.

## Escopo e limites da validação

Sloplint estático por template e CSS próprio quando disponível. Playwright no Edge com contexto separado por aba e resolução, 1280 × 800 e 390 × 844. Templates locais montados no cabeçalho comum com a rotina de seleção de aba. Sem servidor, APIs ou inicialização completa dos módulos. As contagens refletem o HTML inicial. Gráficos, mapas carregados, tabelas preenchidas, cartões dinâmicos e modais abertos exigem validação integrada. A triagem de foco não apontou controles nativos sem indicador no estado medido.

Jost, gradiente de 135° de #F59E0B a #FF5A26 e ordem CONDEPE → SEPLAG Pernambuco → Governo de Pernambuco permaneceram iguais. Cabeçalho de 59 px no desktop e 95 px no celular, z-index 1040 e dropdown 99999 dentro dele. Barras sticky medidas até 1020. Preservar esses elementos comuns.

Os dois JPEGs mostram Programas, que reúne achados de toque, contraste e hierarquia. Arquivos `screenshots/consistencia_tematicas_1280x800.jpg` e `screenshots/consistencia_tematicas_390x844.jpg`, qualidade 70, escala 1, somente viewport, sem leitura no chat.
