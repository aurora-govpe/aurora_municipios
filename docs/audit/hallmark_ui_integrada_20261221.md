# Aurora · Validação integrada com APIs reais

22/12/2026 · Hallmark Lite · **Pendências reproduzidas após a correção — P0 0 · P1 0 · P2 0**

## Validação integrada após a implementação

Playwright no Edge contra `http://localhost:8000/`, sem simulação de APIs. Cada aba teve um contexto próprio em 1280 × 800 e outro em 390 × 844. As verificações extras incluíram a recarga das rotas, o menu, a rolagem para carregar gráficos e a ordenação de Gastos.

| Aba | Evidência nas duas resoluções |
|---|---|
| Início | Dados da página inicial e menu com dez destinos desobstruídos |
| UFs | 109 opções, matriz preenchida e ícone SVG declarado no cabeçalho |
| Regiões | 4 gráficos e 108 linhas após rolagem |
| Municípios | 10 instâncias de ECharts, 17 linhas e 18 respostas de dados |
| Mapas | 92 opções, canvas e resposta de mapa_indicador |
| Gastos Estaduais | 4 gráficos, 28 linhas e detalhamento carregado |
| Programas | 8 respostas, painel preenchido e largura de main igual à viewport |
| NTs | Catálogo e 29 opções |
| Metadados | 15 linhas renderizadas |
| Sobre | 10 contatos carregados pela API |

- **P0.** Os 20 acessos diretos abriram a aba solicitada. As dez recargas móveis mantiveram a aba, incluindo Município com Recife e Programas com cozinhas. Regiões manteve Mata Norte nas duas resoluções. A raiz sem hash abriu Início. O menu levou a UFs e devolveu o foco ao seletor. Em Programas, o excesso móvel passou de 41 para 0 px. Nenhuma sessão apresentou excesso horizontal em html, body ou main.
- **P1.** Os alertas anteriores de contraste deixaram de aparecer. Os nove cabeçalhos ordenáveis de Gastos tiveram no mínimo 68 × 54 px após ordenar no celular. A busca de Mapas e as ações de Regiões atingiram 44 px. O controle de massa crítica e as seis caixas de camadas têm rótulos clicáveis com pelo menos 44 px de altura. Sem falhas de foco ou gráficos fora da largura detectados.
- **P2.** A aplicação registrou `images/aurora_simbolo.svg` como ícone. Não houve nova solicitação com erro de favicon, erro de console ou falha de rede nas sessões finais.

Gradiente, ordem das marcas e camadas do cabeçalho preservados. O sloplint estático segue sinalizando padrões do projeto. A contagem acima cobre os achados desta auditoria nos estados medidos. Não foram esgotados todos os filtros e modais. Os dois JPEGs de UFs foram atualizados na qualidade 70, escala 1, somente viewport, sem leitura no chat.

## Auditoria inicial · P0 2 · P1 2 · P2 1

## P0 — Corrigir antes da publicação

1. **Links diretos perdem o destino.** Abrir `http://localhost:8000/#ufs` em ambas as resoluções ou `#sobre` e `#metadados` no celular terminou em `#inicio`. A sequência registrada foi seleção de Início, inicialização e nova seleção de Início. Em `www/js/app.js:504–507`, o clique automático em `.aurora-default-tab` antecede a leitura da rota por `iniciarApp` e sobrescreve o hash. Centralizar a escolha da aba na inicialização e usar Início só quando não houver destino válido. Repetir a abertura e a recarga dos dez endereços com e sem parâmetros. O acesso pelo menu funcionou.
2. **Programas excede a largura no celular.** Com o resumo das APIs preenchido, `main` mediu 431 px de conteúdo para 390 px disponíveis, excesso de 41 px confirmado em duas sessões. O grupo flexível do banner e o texto institucional chegaram a x = 431. Em `www/js/app.js:691–701`, permitir que o título, os selos e o texto institucional encolham e quebrem linha. Exigir 390/390 em `main` sem esconder texto. Manter a rolagem de tabelas restrita aos seus contêineres.

## P1 — Leitura e toque

1. **Contraste dos dados gerados.** Nas duas resoluções, a triagem marcou 122 textos em UFs, 11 em Programas, 7 em Gastos Estaduais, 1 em Regiões e 1 em Municípios. São candidatos, não 142 defeitos independentes. Priorizar percentuais verdes de UFs (#27AE60 sobre branco, 2,87∶1, `www/js/ufs.js:530–534`), referência PE de Regiões (3,11∶1), totais de Programas (3,19∶1 e 3,77∶1), selos de Gastos (3,59∶1) e subtítulo de fibra municipal (4,30∶1). Usar variantes mais escuras dos tons semânticos e texto escuro sobre o laranja institucional. Confirmar pelo menos 4,5∶1 para texto normal.
2. **Controles móveis gerados abaixo de 44 px.** Em Regiões, sete alvos sinalizados, incluindo “Aprofundar análise” com 36 px de altura (`www/js/regioes.js:3128`). Em Gastos, nove cabeçalhos ordenáveis com 42 px. Em Mapas, a caixa interna da busca de município mede 19 px de altura. Verificar também a área acionável ao redor do campo e ampliar onde necessário. Os seis checkboxes de 16 px têm rótulos associados de 59 px e foram excluídos da contagem. Revalidar após ordenar e recarregar os dados.

## P2 — Identidade no navegador

1. **Ícone da página ausente.** Em sessões com cache frio, `/favicon.ico` respondeu 404 e gerou erro de console. Declarar no cabeçalho um ícone existente do Aurora e verificar o carregamento sem 404. Não houve falha HTTP das APIs nas medições finais.

## Evidências de integração

Playwright no Edge contra `http://localhost:8000/`, sem interceptação ou simulação de dados. Uma aba e uma resolução por contexto, com repetições para diagnóstico. O arquivo JS principal servido coincidiu com o local. A checagem estática usou sloplint sem renderização. Cada linha abaixo resume as duas resoluções, 1280 × 800 e 390 × 844.

| Aba | Evidência de carga | Excesso horizontal de main em px, desktop / mobile |
|---|---|---|
| Início | Resposta de data e página inicial ativa | 0 / 0 |
| UFs | Metadados, fiscal e matriz preenchida, 109 opções | 0 / 0 |
| Regiões | Após rolagem, 4 gráficos e 108 linhas | 0 / 0 |
| Municípios | 10 instâncias de ECharts e 17 linhas, 18 respostas após estabilização | 0 / 0 |
| Mapas | mapa_indicador, canvas e 92 opções | 0 / 0 |
| Gastos Estaduais | 4 gráficos e detalhamento, 213 linhas no desktop e 28 no celular | 0 / 0 |
| Programas | 8 respostas de dados, painel integrado e canvas | 0 / 41 |
| NTs | Catálogo e 29 opções | 0 / 0 |
| Metadados | API e 15 linhas renderizadas | 0 / 0 |
| Sobre | Equipe e 10 contatos | 0 / 0 |

O excesso em html e body foi zero nas 20 combinações. O gradiente de 135° de #F59E0B a #FF5A26 e a ordem CONDEPE → SEPLAG Pernambuco → Governo de Pernambuco foram confirmados no Início. Cabeçalho em 1040, dropdown em 99999 no contexto do cabeçalho e barras sticky até 1020. Sem falhas de foco visível ou gráficos saindo pela direita detectados na triagem. A medição cobre o estado inicial integrado e a carga por rolagem, sem esgotar filtros, subabas, modais ou combinações de dados.

Dois JPEGs de UFs, qualidade 70, escala 1 e somente viewport, reservados à inspeção humana em `screenshots/integrada_ufs_1280x800.jpg` e `screenshots/integrada_ufs_390x844.jpg`. Nenhuma imagem foi aberta no chat.
