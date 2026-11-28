# Progresso: revisores de Linha e Rota (Tiago)

Para o time. Atualizado em **28/11, 12h40**. Entrega: 17h30.

## Em uma frase

A especificação dos revisores está escrita; **a parte com IA ainda não foi construída**.

| Etapa                                                   | Situação                                                               |
| ------------------------------------------------------- | ---------------------------------------------------------------------- |
| Papéis e método                                         | feito                                                                  |
| Dataset e execução do código por regras de Linha e Rota | feito: os scripts executados terminaram sem erro                       |
| Especificação (`bmad-spec`)                             | feita, com duas suposições a confirmar: [spec](spec-revisores/SPEC.md) |
| Pesquisa                                                | busca rápida, com fontes: [método](spec-revisores/metodo.md)           |
| Arquitetura                                             | próximo passo                                                          |
| Revisor de Linha com IA, verificador e provas           | não começou                                                            |
| Revisor de Rota com IA                                  | não começou; primeiro corte se faltar tempo                            |

## O que preciso do time

| Para quem                  | Pedido                                                                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Caio**                   | Ler [o que o Ônibus entrega](spec-revisores/interface-onibus.md) e dizer o que muda na sua versão                                                                                                            |
| **Caio e Pedro**           | Dizer qual código de Ônibus vale e alinhar os limites de "parado" e "fora do traçado"                                                                                                                        |
| **Lucas e Pedro**          | Dizer quem está fazendo `engine/agentes/`                                                                                                                                                                    |
| **Quem cuida do Regional** | O código de triagem usa `claude-haiku-5-5` por padrão (`engine/regional/triage.ts:11`), o mesmo modelo previsto para o revisor de Linha. O enunciado exige modelos diferentes; a SPEC prevê Opus no Regional |
| **Todos**                  | `pnpm check` falha no lint, com erros em `engine/` e `docs/`; `typecheck`, testes, shaders e `build` passaram na minha branch                                                                                |

## Achados que valem para o time

- **Rota:** o pedido de aviso de corredor conta todas as linhas que passam no trecho, não só as lentas ([detalhe](spec-revisores/variaveis.md)).
- **Rota:** o tempo ao vivo reduziu o erro médio por trecho em só 5,45% no teste.
- **Engine:** precisa de Node com suporte a TypeScript; como rodar está no [guia](revisores-guia.md).
