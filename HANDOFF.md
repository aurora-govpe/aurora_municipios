## Onde paramos

- Em 20/12/2026, na branch `codex/aurora-inicio-p0`, o Início e as Fichas Municipais chegaram ao P3. Sem commit nesta sessão.
- O P3 das Fichas incluiu unidades, percentual de pré-natal, acessibilidade dos controles e tabela de comparação responsiva com empates.
- Manter o gradiente original no Início e no comparativo. A ordem das marcas é CONDEPE, SEPLAG e Governo de Pernambuco.

## Próximos passos exatos

1. [ ] Revisar a versão servida diretamente pelo ambiente atualizado, sem substituir templates em memória.
2. [ ] Conferir em aparelho físico os controles do mapa e a tabela com nomes municipais longos.
3. [ ] Se houver tabela paginada, imprimir da segunda página e conferir sua restauração.
4. [ ] Antes de validar fluxos REGIC, conferir a compatibilidade do executável com os dados atuais.

## Bloqueios / validações pendentes

- O P3 foi visto no Chrome com API local, templates em memória, desktop de 1366 e 1440 px e celular emulado de 320 e 390 px.
- Caruaru apresentou 85,3% de cobertura de pré-natal tanto no card quanto no mapa. O comparativo reconheceu empates com dois e três municípios.
- O PDF da vista atual preservou os painéis. Os eventos de impressão restauraram a segunda página de uma DataTable temporária de 25 linhas. Não havia tabela paginada na ficha real.
- O executável existente em `bin/` sinalizou erro de pré-cálculo do REGIC na coluna `origem_lat`. O servidor temporário foi encerrado.
- Passaram `node --check` nos dois scripts e `git diff --check`.
- Seguir as restrições de servidor, versionamento, Docker e validação local de `AGENTS.md`.

## Prompt inicial da próxima sessão

> Leia `AGENTS.md` e `HANDOFF.md`. Revise o P3 das Fichas Municipais no ambiente atualizado. Confira as unidades, os empates e a leitura em desktop e celular, preservando o gradiente e a ordem das marcas.
