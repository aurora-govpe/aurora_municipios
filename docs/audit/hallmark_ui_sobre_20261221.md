# Aurora · Sobre (Nosso Time) — Hallmark Lite

21/12/2026 · 1280×800 e 390×844 · **Pendências após validação — P0 0 · P1 0 · P2 0**

## Validação após os ajustes em `www/css/sobre.css`

| Verificação | Desktop 1280×800 | Mobile 390×844 |
|---|---|---|
| Overflow horizontal em html, body e main | 0 px | 0 px |
| Elementos fora da largura / textos cortados | 0 / 0 | 0 / 0 |
| Alvos abaixo de 44 × 44 px no celular | — | 12 → 0 |
| Contraste do seletor | 3,11 → 5,61∶1 | 3,11 → 5,61∶1 |
| Movimento reduzido no cartão sob o ponteiro | 0 s, sem deslocamento | 0 s, sem deslocamento |
| Falhas de foco detectadas / erros de console / rede | 0 / 0 / 0 | 0 / 0 / 0 |

O gradiente, a ordem das marcas e as colunas foram preservados. O único alerta de contraste remanescente corresponde ao logotipo. O sloplint estático registrou 8 FAIL, 1 REFLEX e 2 WARN. A triagem considerou as convenções do Aurora e as medições do DOM. Nenhum achado adicional foi confirmado. A resposta da equipe foi simulada com o CSV local nas duas sessões. Os JPEGs foram salvos para inspeção humana.

## Auditoria inicial — P0 0 · P1 2 · P2 1

## P0 — Nenhuma quebra observada

O Playwright mediu 0 px de overflow horizontal em `main`, nenhum elemento fora da largura da tela, nenhum texto cortado e zero erros de console nas duas resoluções. Os dez cartões formaram quatro colunas no desktop e uma no celular. As dez fotos carregaram e os dez contatos tinham links de e-mail.

O teste usou os templates e o renderizador locais com a resposta da equipe simulada em memória a partir do CSV. A API em execução ficou fora do teste. Sem sticky visível na aba. No mobile, o cabeçalho tem z-index 1040, o dropdown 99999 dentro dele e o assistente 9998. Nenhuma sobreposição com os contatos foi detectada no fim da página.

## P1 — Aumentar 12 alvos de toque no celular

Os dez links de e-mail medem 30 px de altura (`www/js/app.js:1220`). No cabeçalho, “Ir para o Início” mede 32 px e o seletor de aba mede 30 px (`templates/base.html`). Aumentar a área clicável para pelo menos 44 × 44 px no mobile, mantendo as cápsulas, os ícones e a largura dos cartões. Conferir que os endereços continuam inteiros a 390 px e que as áreas de toque não se sobrepõem.

## P1 — Melhorar a leitura do seletor de aba

Nas duas resoluções, o texto branco de `#aurora_nav_ativa_label` sobre o fundo #FF5A26 de `#btn_aurora_nav_dropdown` apresenta contraste de 3,11∶1. Aplicar um tom escuro da paleta Aurora ao texto e ao indicador do seletor, mantendo o laranja. Validar pelo menos 4,5∶1 para o texto. A mesma razão no logotipo não exige alterar a marca.

## P2 — Respeitar a preferência por movimento reduzido

Mesmo com redução de movimento ativa, os cartões mantêm transição de todas as propriedades por 200 ms e uma regra de deslocamento ao passar o mouse (`www/js/app.js:1213`). Em `#sobre_equipe_grid`, desativar deslocamento e transição nesse modo. Preservar a sombra e a borda colorida. Aplicar a regra aos cartões gerados, que não usam a classe `.team-card`.

Preservar o gradiente de 135° de #F59E0B a #FF5A26 e a sequência CONDEPE → SEPLAG Pernambuco → Governo de Pernambuco, confirmados nas duas resoluções.
