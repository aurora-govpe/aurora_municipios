# NTs — auditoria Hallmark Lite

**Validação após a implementação — 0 P0, 0 P1 e 0 P2 pendentes no escopo medido.** O diagnóstico inicial abaixo registra os seis achados anteriores à intervenção.

| Medição final | Desktop 1280 × 800 | Mobile 390 × 844 |
|---|---:|---:|
| Excesso em html, body e main, catálogo e leitor | 0 px | 0 px |
| Elementos fora da largura ou textos cortados na aba | 0 | 0 |
| Controles abaixo de 44 × 44 px no catálogo e no leitor | Critério móvel | 0 de 46 e 0 de 7 |
| Início da grade de publicações | 288 px | 348 px |
| Largura interna e disponível na NT-00 | 1230 / 1230 px | 356 / 356 px |
| Erros de console e rede | 0 | 0 |

- **P0.** Os selos e títulos quebram em linhas. O título da NT-01 ocupou duas linhas no celular, com largura de 306 px para 306 disponíveis. A função de compartilhamento da NT-00 foi carregada sem acionar envio. O compilador recebeu a correção dos escapes. Para notas antigas, o servidor corrige três sequências de texto no envio do HTML sem regravar os arquivos.
- **P1.** A triagem de contraste sinalizou apenas a marca Aurora (3,11 para 1), mantida na cor original. Nenhum alvo testado com foco visível ficou sem contorno e sem sombra. Os SVGs do cabeçalho ficaram dentro da tela. Não havia modal aberto nem barra fixa sobreposta nos estados medidos.
- **P2.** A categoria móvel passou a usar um seletor nativo. A grade avançou 174 px no celular. Busca sem resultados, restauração das 21 publicações, filtro por categoria, abertura da NT-00, troca para NT-01 e retorno ao catálogo funcionaram nas duas resoluções.
- **Método.** Sessões independentes de Edge com Playwright, HTMLs e CSV locais. A API foi simulada em memória com as substituições lidas do código Go. Não se executou o servidor nem a recompilação das notas. Não foram testados o compartilhamento externo ou todos os gráficos das publicações.
- **Verificador estático.** Resultado bruto final de 3 FAIL, 2 REFLEX e 5 WARN. Os três alertas principais se referem à assinatura CSS, ao recorte global de overflow e ao foco não identificado no template isolado. A aba carrega os estilos pelo CSS compartilhado. A validação no DOM confirmou o foco e as larguras. Os alertas de estados, tipografia, paleta e sintaxe do template não indicaram outra quebra funcional.

## Diagnóstico inicial — 3 P0, 2 P1 e 1 P2

## P0 — Corrigir primeiro

1. **A faixa de selos alarga o catálogo e o leitor no celular.** Em ambos, `main` tem 422 px para 390 disponíveis. Cinco elementos passam do limite, incluindo o contador de publicações, o título e a descrição. O excesso de 32 px não aparece em `html` ou `body`. Permitir quebra entre selos, definir largura mínima zero no bloco de texto e conferir que o contador permaneça legível. Critério de aceite em 390 px — nenhum elemento além da borda e `main.scrollWidth === main.clientWidth` nas duas vistas. Referência em `templates/nts.html:6–20`.

2. **Erro de sintaxe dentro da NT-00.** Ao abrir a primeira publicação, o navegador registrou `Invalid or unexpected token` nos dois tamanhos. No celular, o evento foi localizado em `NT-00-2026_Metodologia_Planejamento_Estrategico_PPA_PE.html:2256–2257`. Uma quebra de linha literal interrompe a string que combina o título da figura e o do documento. O texto da nota aparece, mas o bloco de script afetado não executa. Corrigir a geração do HTML na origem da publicação, sem editar a junction de dados. Reabrir a nota e verificar as ações das figuras e o console. Não extrapolar para as demais notas.

3. **Título da publicação cortado no leitor móvel.** O status tem 266 px disponíveis para textos de 552 px na NT-00 e 523 px na NT-01. Não há atributo de título no indicador. Permitir leitura integral por quebra de linha ou expansão acessível por toque e teclado, mantendo o código da nota e as ações visíveis. Referências em `templates/nts.html:80–102` e `www/js/app.js:1156`.

## P1 — Acessibilidade e interação

1. **Alvos de toque pequenos.** No celular, 53 de 53 controles medidos no catálogo e 7 de 7 no leitor ficaram abaixo de 44 px em pelo menos uma dimensão, incluindo dois controles do cabeçalho compartilhado em cada vista. A busca mede 38 px de altura, as categorias 26, a leitura 34, o link externo 30 e o seletor de nota 24. Garantir área acionável de pelo menos 44 × 44 px, priorizando navegação, filtros e ações do leitor. Preservar o formato arredondado. Referências em `templates/nts.html:31–35,51–90` e `www/js/app.js:961–974,1031–1035`.

2. **Contraste de ações.** A triagem apontou 24 textos suspeitos no catálogo e quatro no leitor por resolução, contando a marca e o menu global. Branco sobre laranja mediu aproximadamente 3,11 para 1 em “Todas”, “Ler Nota Técnica” e “Tela Cheia”. Usar o laranja escuro já existente no Aurora em ações com texto pequeno e conferir contraste mínimo de 4,5 para 1. Conferir também “Nova Aba” (4,48 para 1). Preservar o sol e a assinatura institucional.

## P2 — Acabamento do catálogo

1. **A primeira publicação aparece tarde no celular.** A grade inicia em y=522 de 844 px, contra y=288 de 800 no desktop. Após ampliar os alvos, manter a busca e a categoria ativa à vista e oferecer as demais categorias em um seletor compacto. Preservar a contagem e a opção “Todas”. Referência em `templates/nts.html:25–40`.

## Verificações sem pendência confirmada

- Desktop sem excesso horizontal. O documento da primeira nota coube nos 1230 px do iframe no desktop e nos 340 px no celular. O excesso móvel pertence ao cabeçalho externo.
- Busca sem resultados, limpeza, filtro por categoria, restauração das 21 notas e retorno ao catálogo funcionaram. A triagem de foco não encontrou controles simultaneamente sem contorno e sem sombra. Nenhum erro de rede registrado.
- Nenhuma sobreposição de barra fixa ou modal foi observada nos estados medidos. Os SVGs do cabeçalho ficaram dentro dos limites. A medição não cobre todos os gráficos internos das 21 publicações.
- Preservar Jost, o gradiente do sol a 135° de âmbar para laranja e a ordem CONDEPE, SEPLAG e Governo de Pernambuco.
- O verificador estático do template registrou 5 FAIL, 2 REFLEX e 4 WARN. Regras incompatíveis com o sistema existente e alertas não confirmados no DOM não foram contabilizados como defeitos.

Capturas para inspeção humana em [desktop](screenshots/nts_1280x800.jpg) e [celular](screenshots/nts_390x844.jpg), JPEG de viewport, qualidade 70 e escala 1.
