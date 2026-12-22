# Aurora · Filtros e modais com dados reais

22/12/2026 · Hallmark Lite · **Pendências reproduzidas entre os oito achados iniciais — P0 0 · P1 0 · P2 0**

## Validação integrada após as correções

Playwright no Edge com APIs reais em `http://localhost:8000/`, uma aba por contexto e uma resolução por sessão. Os resultados abaixo cobrem os fluxos testados em 1280 × 800 e 390 × 844.

| Aba | Resultado |
|---|---|
| Início | A consulta por Recife exibiu sugestões nas duas resoluções. |
| UFs | A troca de UF atualizou o painel. Série e metadados devolveram o foco após Esc. A assistente ficou indisponível com o modal aberto. Fechar mediu 44 × 44 px no celular. |
| Regiões | A troca de recorte manteve quatro gráficos e 108 linhas renderizadas. |
| Municípios | A troca de município foi exercitada separadamente dos diálogos. Série, metadados de fibra e de indicador devolveram o foco aos botões. Só a fonte ficou aberta durante a consulta bibliográfica. Esc restaurou o diagnóstico e a referência selecionada. Ao sair do diagnóstico, o foco voltou ao botão Seções. |
| Mapas | Regionalização, camada quilombola e busca funcionaram. Esc ocultou a lista, manteve Recife no campo e preservou o foco. |
| Gastos Estaduais | Seleção de modalidade e busca atualizaram o detalhamento de 28 para 10 linhas renderizadas, sem o alerta de contraste anterior. |
| Programas | Obras exibiu 56 rótulos de agrupamentos no desktop e 22 no celular após alternar a visão. A busca por Recife encontrou 128 registros. O excesso horizontal móvel caiu de 20 para 0 px e a busca terminou em x = 349 px. |
| NTs | Busca, limpeza e seleção de categoria móvel atualizaram o catálogo. |
| Metadados | A consulta por população exibiu 14 linhas e o fechamento retornou ao indicador. |
| Sobre | Dez contatos carregados, sem filtros ou modais próprios. |

O mapa de Obras passou a usar Noto Sans Regular nos rótulos com glifos de `demotiles.maplibre.org`. A fonte respondeu HTTP 200. Não houve erros de console ou rede nos fluxos finais. Os dois JPEGs de UFs foram atualizados sem leitura no chat.

O sloplint estático ainda sinaliza padrões do projeto. A expansão de todos os painéis municipais também gerou alertas automáticos de contraste em conteúdo de fundo fora dos diálogos. Eles não foram classificados individualmente nesta revisão de filtros e modais. A validação não esgotou as combinações de dados nem incluiu leitor de tela.

## Auditoria inicial · 4 P0 · 3 P1 · 1 P2

## P0 — Falhas reproduzíveis

1. **A fonte abre atrás do diagnóstico municipal.** Em Municípios, abrir o diagnóstico e escolher uma referência deixa dois modais simultâneos com z-index 1055. Nas duas resoluções, o topo da fonte continua recebendo o diagnóstico e o foco permanece nele. Esc fecha o diagnóstico, deixa a fonte aberta e remove `modal-open` do corpo. Em `www/js/ficha.js:2645–2677` e `templates/ficha.html:2346,2418`, exibir os detalhes dentro do diagnóstico ou alternar os diálogos sem empilhá-los. Ao voltar, restaurar o foco na referência e a posição de leitura.

2. **A assistente abre, mas não aceita digitação sobre a série de UFs.** O acionador (9998) recebe cliques acima do modal (1055). A assistente abre, o foco retorna à série e quatro caracteres digitados resultam em campo vazio, tanto no desktop quanto no celular. Não houve envio. No mobile o botão também cobre conteúdo. Em `www/css/core.css` e `www/js/app.js`, desativar a assistente enquanto houver modal ativo e restaurar o acesso após o fechamento. Validar uma única superfície interativa por vez.

3. **A busca de Obras ultrapassa o celular.** Em Programas → Obras, `main` mede 410/390 px e a busca termina em x = 484 px. A busca por Recife reduz 1.549 registros para 128 e a limpeza restaura o total, mas o excesso de 20 px persiste. Desktop sem excesso. Em `www/js/programa.js:5842–5848` e nos estilos da tabela, permitir quebra dos controles, limitar a busca à largura disponível e manter rolagem horizontal apenas na tabela. Revalidar após filtrar e limpar.

4. **Falha na contagem de agrupamentos do mapa de Obras.** A seleção dessa pauta produz dois erros de console em ambas as resoluções. O estilo sem `glyphs` rejeita o `text-field` de `obras_cluster_count` e a atualização tenta alterar a camada inexistente. O restante do painel carrega. Em `www/js/programa.js:5433,5633–5677`, fornecer glifos compatíveis com a fonte do mapa e verificar a existência da camada antes de alternar sua visibilidade. Confirmar os números dos agrupamentos e a troca de camadas sem erros.

## P1 — Acessibilidade e leitura

1. **Foco perdido ao sair.** Esc encerra a série e os metadados de UFs, mas o foco passa para `body`. Em Municípios, os metadados também não devolvem o foco ao acionador. A aba Metadados e o diagnóstico municipal restauraram o foco. Reutilizar esse comportamento nos acionadores programáticos, guardando a origem até `hidden.bs.modal` e tratando a remoção do botão após aplicar filtros.

2. **Alvos pequenos no celular.** Na série de UFs, o botão de fechar mede 28 × 60 px. Em Obras, oito alvos estão abaixo de 44 px, incluindo busca de 38 px de altura e página 1 com 33 × 38 px. Reservar pelo menos 44 × 44 px e impedir que o título comprima o botão de fechar. As seis caixas de Mapas e a de massa crítica de Regiões têm rótulos acionáveis maiores e não entram nessa contagem.

3. **Contraste após interação.** Os textos auxiliares do diagnóstico e da sugestão de Mapas chegam a 2,56∶1. Obras tem sete suspeitas, incluindo selos com 2,15∶1 e 3,56∶1. Gastos registra um texto verde com 3,30∶1 após filtrar. Usar variantes mais escuras para texto em fundo claro e texto escuro nos selos claros. Manter as categorias cromáticas do Aurora e atingir 4,5∶1 para texto normal.

## P2 — Consistência das buscas

1. **Esc fecha sugestões no Início, mas não em Mapas.** A busca por Recife retorna uma opção nos dois campos. Em Mapas, a lista permanece visível após Esc nos dois tamanhos. Em `templates/mapas.html:521` e `www/js/mapas.js`, fechar a lista sem apagar a consulta nem mover o mapa e manter o foco no campo.

## Cobertura e evidências

Playwright no Edge em `http://localhost:8000/`, com APIs reais, sem interceptação. Sessões independentes por aba e viewport, 1280 × 800 e 390 × 844. Sloplint estático sem renderização. Foram examinados os fluxos abaixo, sem esgotar combinações de filtros ou todos os indicadores.

| Aba | Verificação nas duas resoluções |
|---|---|
| Início | Sugestão de Recife com 44 px de altura e fechamento por Esc |
| UFs | Troca de UF, abertura de série e metadados, dois gráficos de 500 × 350 no desktop e 308 × 350 no celular |
| Regiões | Troca de recorte, quatro gráficos e 108 linhas após a carga |
| Municípios | Seletor com busca, troca de município, metadados, diagnóstico e fontes. Após “Expandir tudo”, a primeira série abriu dois gráficos no modal compartilhado de UFs. Esc retornou a body e o botão de fechar mediu 32 × 32 px no celular, reforçando os dois primeiros P1 |
| Mapas | Regionalização, camada quilombola, busca municipal e sugestões |
| Gastos Estaduais | Filtros móveis expandidos, modalidade e busca de Recife. Tabela de 28 para 10 linhas renderizadas |
| Programas | Seleção de Obras, busca, limpeza, paginação e mapa |
| NTs | Busca por educação, limpeza, categoria móvel e estado sem resultados |
| Metadados | Busca por população, abertura do indicador, retorno do foco e estado vazio |
| Sobre | Dez contatos carregados. Sem filtros ou modais próprios no estado exibido |

Nos fluxos medidos, html e body permaneceram sem excesso horizontal. As listas de município e modalidade couberam na tela. Barras sticky em 1020, listas de seleção em 10050 e 1055 e modais em 1055. O gradiente institucional e a ordem das marcas foram preservados. Sem erros de rede nas execuções finais. O teste de foco por DOM não substitui leitor de tela.

Somente dois JPEGs do modal de série de UFs, qualidade 70, escala 1 e viewport sem página completa, em `screenshots/filtros_modais_1280x800.jpg` e `screenshots/filtros_modais_390x844.jpg`. Reservados para inspeção humana, sem leitura no chat.
