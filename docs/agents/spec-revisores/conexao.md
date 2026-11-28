# Ponto de conexão do revisor de Linha

Situação em 28/11, 12h53. **Ônibus → Linha: testado com saída real. Linha → mapa: só a tabela de conversão. Modelo de IA: ainda não é chamado.**

```
Ônibus (Relatorio[]) -> conectar() -> regra sai na hora (Envelope, autor "regra") -> mapa
                                   -> agente em engine/agentes/ (falta)
                                        usa criarFerramentas, contextoDo*, SCHEMA_PARECER
                                   -> verificar() -> aplicarPareceres() -> Envelope "llm:<modelo>"
```

A tela não espera o modelo, que pode levar até 20 s: mostra a regra e depois troca pelo parecer.

## Ônibus → Linha (`engine/linha/conexao.ts`)

Chamada: `conectar(relatorioDaLinha, relatoriosDosOnibus)` devolve `filhos` (aceitos), `semDado` e `rejeitados` com o motivo. O encaixe é pelo id: cada item de `filhos` da Linha é um `agente` do Ônibus.

Teste de 28/11 com dados reais (caso adicional, linha 371, 14h00Z; Linha desta branch, Ônibus de `agentes-hierarquia`, commit `0f0e26d`):

| Medida                                        | Resultado                                      |
| --------------------------------------------- | ---------------------------------------------- |
| Ônibus citados pela Linha e achados no Ônibus | sentido `n2a4` 14 de 14; sentido `qyd7` 1 de 1 |
| Relatórios do Ônibus                          | 28, dos quais 24 com previsão                  |
| Tempo de cálculo, sem a leitura dos arquivos  | Linha 2 ms, Ônibus 13 ms (uma execução)        |

O teste de ids cobre uma linha num instante. A validação de campos (`errosDoOnibus`) roda nos 3 relatórios guardados em [`exemplos/`](exemplos/). Se o código de Caio for outro, é preciso repetir.

**Regras de encaixe (13h30):** a Linha lê os filhos atuais e os veículos citados nos próprios alertas. Ônibus sem linha na última leitura (`servico` vazio) é aceito; o que informa outra linha é recusado. Em 563 relatórios (`principal-a`, 14h00Z): 2.302 de 2.330 filhos encaixados, 28 recusados, 544 linhas com posição para o mapa. Repetir com `node engine/linha/teste-integracao.ts`.

## Linha → mapa de Lucas (`lib/swarm/types.ts`, já na `dev`)

**Bloqueio antes da tabela:** o mapa monta os agentes a partir do GPS **ao vivo** da SMTR. O engine roda no **replay** do dataset, em que os veículos foram renomeados (`SA-…`). Esses ids não correspondem aos do GPS ao vivo, e o enunciado proíbe tentar recuperar os dados reais. Opções:

- (a) o mapa ganha um modo replay, já previsto na SPEC ("REPLAY · horário simulado") — recomendada;
- (b) o mapa ao vivo continua só com regras, e os revisores ganham uma tela de replay.

| `SwarmAgent`        | De onde sai no engine                    | Atenção                                                                                                                                                                         |
| ------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | `agente`                                 | engine: `linha:<servico>:<shape_id>`, um por sentido; mapa: `linha:<servico>`. Lucas escolhe juntar (vale o pior estado) ou mostrar os dois                                     |
| `level`             | `nivel`                                  | `onibus` vira `veiculo`                                                                                                                                                         |
| `parent`            | não vem no relatório                     | o mapa exige um pai `rota` para cada linha; os corredores do engine só incluem trechos lentos e mudam a cada instante. Primeira versão: só Ônibus e Linha, com o pai a combinar |
| `lng`, `lat`        | `metricas.lon`, `metricas.lat` do Ônibus | a Linha não traz posição: usar a dos filhos ou a do ponto `metricas.ponto_ref` pelo GTFS                                                                                        |
| `state`, `summary`  | `estado`, `resumo`                       | depois de um descarte, `estado` é recalculado; `resumo` ainda é o texto da regra                                                                                                |
| `awake`             | não existe                               | derivar: tem evento, ou estado diferente de `ok`                                                                                                                                |
| `author`            | `Envelope.autor`                         | mesmo formato que o mapa já usa: `regra` ou `llm:<modelo>`                                                                                                                      |
| `children`          | `filhos.length`                          |                                                                                                                                                                                 |
| `vehicleId`, `mode` | id depois de `onibus:`                   | só casa com o mapa na opção (a)                                                                                                                                                 |
| `Swarm.tick`        | `tick`                                   | engine: texto ISO; mapa: segundos Unix                                                                                                                                          |
| `SwarmMessage`      | `pedidos` (sobem)                        | consultas virão do registro do agente; `pedidos[].acao` hoje é texto livre que começa pelo nome da ação                                                                         |

A conversão está em `engine/linha/mapa.ts` (`paraMapa`), que usa os tipos de `lib/swarm/types.ts` sem alterar arquivos de Lucas. Ela devolve a linha, os ônibus com posição, as consultas feitas e o relatório que sobe. Quem chama informa o `pai`. Testada com os exemplos reais; **nenhuma tela chama essa função ainda**, e o mapa precisa do modo replay.

## Linha → Regional (código de Pedro)

`applyLineReports` lê `n_ativa`, `n_plan`, `cv` e `ciclo_s`; a Linha enviava só `frota_planejada`, `cv_headway` e `tempo_ciclo_s`. Agora envia também `n_plan` (linha inteira), `cv` e `ciclo_s`. Na linha 371, o Regional recebeu `n_plan` 12, `cv` 1,21 e `ciclo_s` 4813.

`n_ativa` **fica de fora de propósito**: o Regional não conta veículo que não se moveu, a Linha conta. Substituir poderia fazer parecer que há ônibus sobrando. Falta combinar com Pedro.

## Travas

| Trava                                                        | Onde é aplicada                          | Teste em `gates.test.ts`                        |
| ------------------------------------------------------------ | ---------------------------------------- | ----------------------------------------------- |
| Só o mesmo instante e campos obrigatórios                    | `errosDoOnibus`                          | sim                                             |
| Só os ônibus da própria linha                                | `conectar`, `consultarFilho`             | sim                                             |
| Texto livre fora do contexto; id com texto é neutralizado    | `contextoDoCandidato`, `leituraDoOnibus` | sim                                             |
| Até 8 chamadas e 20 s                                        | `criarFerramentas`                       | sim (o corte da chamada ao modelo é do runtime) |
| Resposta sem texto livre: veredito e motivo de lista fechada | `SCHEMA_PARECER`, `verificar`            | sim                                             |
| `stop_reason` diferente de `end_turn` reprova                | `verificar` (resposta final)             | sim                                             |
| Evidência citada precisa ter sido lida no turno              | `verificar`                              | sim                                             |
| Confirmar ou descartar exige evidência                       | `verificar`                              | sim                                             |
| Teto 0,6 em `viagem_nao_saiu`                                | `verificar`                              | sim                                             |
| Só evento confirmado mantém pedido                           | `aplicarPareceres`                       | sim                                             |
| Modelo de Linha diferente do de triagem                      | `modelosDiferentes`                      | sim; **falta o runtime chamar**                 |

### O que as travas não garantem

- O verificador confere que a evidência **foi lida**, não que ela **sustenta** o veredito. Isso só se mede com os casos julgados por uma pessoa.
- Há duas ferramentas: consultar um ônibus e ver intervalos. Não há uma só para a frota; a contagem vai nas medidas da linha. `desvio` raramente tem leitura de intervalo no ponto do alerta.
- Nenhum modelo foi chamado, então não há teste de comportamento nem de injeção contra um modelo real.
- Faltam o registro de cada chamada, a nova tentativa e o corte por tempo, que dependem do runtime.
- O vínculo entre pedido e evento usa o texto copiado pela regra; um id no pedido seria mais seguro.

## O que o motor faz

Implementado em `engine/agentes/linha.ts` (`revisarLinha` e `revisarTick`), testado com modelo simulado. Os limites de 8 chamadas e 20 s valem **por candidato**. Evento sem parecer (sem chave, falha, sem gatilho) mantém o que a regra relatou. Falta uma rota do app que o chame.

Passos:

1. Montar o contexto só com `contextoDoCandidato` e `leituraDoOnibus`.
2. Expor `consultar_filho(id, pergunta)` e `ver_intervalos(onde)` com `strict: true` (já vêm em `requisicao`); o modelo não informa `T`, linha nem ponto. Criar as ferramentas por candidato: `criarFerramentas(rel, filhos, Date.now, acordar, leitorDeIntervalos(dadosDaLinha, ctx, rel, candidato))`.
3. Pedir a saída com `output_config.format` e `SCHEMA_PARECER`.
4. Conferir `stop_reason`: em `tool_use` executa a ferramenta; a resposta final passa por `verificar`.
5. Reprovou: uma nova tentativa com o texto do erro. Falhou de novo, recusou ou estourou: `envelopeDeRegra`. O Haiku 5.5 não tem fallback de recusa no servidor.

## Plugar o agente (`engine/linha/agente.ts`)

O motor usa `DEFINICAO`: `requisicao(linha, candidato)` monta a primeira chamada à Messages API; `executar(ferramentas, nome, entrada)` roda o `tool_use`; `verificar(texto, stop_reason, candidato, ferramentas.emitidas)` confere a resposta final. Depois: `aplicarPareceres` e `paraMapa`. O prompt é o corpo de `skills/revisor-linha/SKILL.md`. O teste `agente.test.ts` percorre um caso com o **modelo simulado**.

## Antes do deploy

O prompt é lido do disco: no Next.js, incluir `skills/revisor-linha/SKILL.md` em `outputFileTracingIncludes` da rota que rodar o agente.

`data/` não vai para o Git. O que lê `data/cache/` funciona no computador e falha na Vercel. Falta gerar e versionar um arquivo compacto por linha ou instante, como a SPEC prevê.
