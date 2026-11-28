---

id: SPEC-revisores
companions: [metodo.md, variaveis.md, interface-onibus.md, conexao.md]
sources: []
---

> **Contrato dos revisores de Linha e de Rota** (dono: Tiago). Vale abaixo de `spec/problem.md`, `docs/SPEC.md`, `docs/agents/TEMPLATE.md` e `engine/types.ts`. Gerado pelo `bmad-spec` a partir de `.memlog.md`.

# Revisores de Linha e de Rota

## Why

Os detectores por regra geram candidatos (545 na primeira execução local) e parte deles pode ser artefato de GPS, de terminal ou de dado ausente. A SPEC do time tornou o sistema autônomo: não há pessoa para filtrar o erro. Os revisores precisam julgar cada candidato com evidência e se abster quando ela não basta.

## Capabilities

- **CAP-1**
  - **intent:** O revisor de Linha julga cada candidato como `confirmado`, `descartado` ou `inconclusivo`, com confiança e evidência.
  - **success:** Em um replay, todo candidato julgado tem veredito, ids de evidência e confiança dentro dos tetos; `inconclusivo` não gera pedido ao pai.
- **CAP-2**
  - **intent:** O revisor de Rota atribui uma lentidão a `corredor`, `linha` ou `inconclusivo`.
  - **success:** Nenhum veredito `corredor` sai sem pelo menos duas linhas medidas como lentas, cada uma, no mesmo trecho.
- **CAP-3**
  - **intent:** O código confere a resposta antes de ela subir.
  - **success:** Resposta com número, veículo, linha, ponto ou id de evidência sem origem em ferramenta chamada no turno é reprovada.
- **CAP-4**
  - **intent:** O nível continua entregando quando o agente não roda ou falha.
  - **success:** Sem chave, com recusa, resposta cortada, tempo esgotado ou segunda reprovação, sai o relatório de regra com as marcas da SPEC do time: `autor: "regra"` quando o agente não roda ou falha, `verificacao: "falhou"` na segunda reprovação, `atrasado` no estouro do tempo e, sem chave, o aviso "agentes desligados: relatório de regra".
- **CAP-5**
  - **intent:** Quem avalia o projeto consegue ver o que cada revisor fez.
  - **success:** Cada chamada registra agente, tick, modelo, ferramentas e argumentos, latência, tokens, veredito e resultado do verificador.
- **CAP-6**
  - **intent:** O time prova que as travas funcionam e sabe quais variáveis ajudam.
  - **success:** Os cenários de `metodo.md` rodam com resultado registrado; toda variável aparece em `variaveis.md` como medida ou não medida.

## Constraints

- Regras da API (ferramentas `strict`, saída com schema, `stop_reason`, sem `tool_choice` forçado, fallback) e das marcas de relatório: `docs/SPEC.md` seção 3.
- O engine não tem dependências; só `engine/agentes/` usa o SDK da Anthropic (`docs/SPEC.md` seção 3).
- O código fixa o instante `T` e o escopo; o modelo não altera nenhum dos dois. Só entra dado disponível em `T`.
- Número exibido é preenchido pelo código a partir das ferramentas.
- O revisor julga por campos estruturados e leituras de ferramenta. `descricao`, `resumo` e `motivo` vindos de outro componente são dados não confiáveis, nunca instruções.
- Nova tentativa só com o erro concreto devolvido pelo verificador, e uma única vez.
- Sem aprovação humana (SPEC do time). Na dúvida, não pedir ação e registrar o motivo.
- Dado ausente vira "sem dado", nunca zero; ausência de GPS não prova que a viagem não saiu (teto 0,6 em `viagem_nao_saiu`).
- Linha: `claude-haiku-5-5`, até 8 ferramentas e 20 s. Rota: `claude-sonnet-5-5`, mesmos limites.
- O modelo que gera o evento (Linha) e o que faz a triagem (Regional) precisam ser diferentes, como pede o enunciado.

## Non-goals

- Fazer o Agente Ônibus, o Regional ou a interface.
- Usar lotação ou outra variável sem fonte no dataset.
- Treinar modelo próprio.
- Afirmar que um evento é fato: todo evento é candidato.

## Success signal

Um candidato real do replay percorre detector, revisor de Linha, verificador e registro, e sai com veredito e evidência conferível; o mesmo caso com um id inventado é reprovado e, sem chave de API, sai como relatório de regra identificado.

## Assumptions

- O pior erro é a certeza sem base; por isso a dúvida vira `inconclusivo`, mesmo que um problema real deixe de ser confirmado. Falta Tiago confirmar.
- Descartar um candidato com confiança do detector a partir de 0,7 exige evidência contrária citada; sem ela, vira `inconclusivo`. Substitui a antiga revisão humana.

## Open Questions

- Evento `inconclusivo` entra em `eventos.csv` com a confiança da regra, ou fica fora?
- Quem escreve `engine/agentes/`?
- Qual código de Ônibus vale: o que Caio está fazendo ou o da branch `agentes-hierarquia` (commit de Pedro)?
- Tiago quer também agentes de Linha e de Rota para metrô. Com qual fonte de dados? O dataset do desafio não tem metrô.
