# Progresso: agentes de Linha e Rota (Tiago)

Atualizado em **28/11, 12h57**. Entrega: 17h30.

## Meus agentes

| Agente          | Situação                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------- |
| Linha de ônibus | base pronta: regras, ligação com o Ônibus e travas com testes. **A IA ainda não é chamada** |
| Rota de ônibus  | base por regras; sem a parte de IA                                                          |
| Linha de metrô  | não começou                                                                                 |
| Rota de metrô   | não começou                                                                                 |

**Metrô:** o dataset do desafio não traz GPS nem horários de metrô. Sem outra fonte, esses dois agentes não têm o que medir, e não podem apresentar estimativa como dado real.

## Agora

Esperando **Caio enviar o contexto** para o GitHub. Com ele, comparo com [o que o Ônibus entrega](spec-revisores/interface-onibus.md) e construo os agentes.

## Feito

- [Especificação](spec-revisores/SPEC.md), [método com fontes](spec-revisores/metodo.md) e [variáveis](spec-revisores/variaveis.md).
- [Ligação com o Ônibus](spec-revisores/conexao.md): na linha 371, num instante, 15 de 15 ônibus encontrados (código de `agentes-hierarquia`).
- Travas em `engine/linha/gates.ts`, com testes.

## Avisos para quem integra

- O mapa ao vivo e o dataset não compartilham os ids dos veículos ([detalhe](spec-revisores/conexao.md)).
- `data/` não vai para o Git: o deploy precisa de arquivos compactos versionados.
- Linha e triagem precisam de modelos diferentes; o código de triagem usa por padrão o modelo previsto para Linha.
- Como rodar o engine: [guia](revisores-guia.md).
