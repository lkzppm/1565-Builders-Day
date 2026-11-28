# Progresso: revisores de Linha e Rota (Tiago)

Para o time. Atualizado em **28/11, 12h53**. Entrega: 17h30.

## Em uma frase

A ligação Ônibus → Linha e as travas em código estão prontas e testadas; **nenhum modelo de IA é chamado ainda**.

| Etapa                             | Situação                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Especificação e pesquisa rápida   | feito: [spec](spec-revisores/SPEC.md), [método](spec-revisores/metodo.md)                               |
| Ônibus → Linha                    | testado com saída real: 15 de 15 ônibus encontrados na linha 371 ([conexão](spec-revisores/conexao.md)) |
| Travas em código                  | feito, com testes (`engine/linha/gates.ts`)                                                             |
| Linha → mapa                      | só a tabela de conversão; falta decidir ao vivo ou replay                                               |
| Agente com IA (`engine/agentes/`) | não começou                                                                                             |
| Rota                              | fora da primeira versão da conexão (proposta)                                                           |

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
