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

## Linha → mapa de Lucas (`lib/swarm/types.ts`, branch `feat/mapa-ao-vivo`)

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

A função de conversão pertence a `lib/swarm/`, que é de Lucas.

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
- A única ferramenta é consultar o ônibus. Faltam as de passagens, intervalos e frota; até lá, julgar comboio e buraco fica limitado.
- Nenhum modelo foi chamado, então não há teste de comportamento nem de injeção contra um modelo real.
- Faltam o registro de cada chamada, a nova tentativa e o corte por tempo, que dependem do runtime.
- O vínculo entre pedido e evento usa o texto copiado pela regra; um id no pedido seria mais seguro.

## O que o runtime precisa fazer

1. Montar o contexto só com `contextoDoCandidato` e `leituraDoOnibus`.
2. Expor `consultar_filho(id)` com `strict: true`; o modelo não informa `T`.
3. Pedir a saída com `output_config.format` e `SCHEMA_PARECER`.
4. Conferir `stop_reason`: em `tool_use` executa a ferramenta; a resposta final passa por `verificar`.
5. Reprovou: uma nova tentativa com o texto do erro. Falhou de novo, recusou ou estourou: `envelopeDeRegra`. O Haiku 5.5 não tem fallback de recusa no servidor.

## Antes do deploy

`data/` não vai para o Git. O que lê `data/cache/` funciona no computador e falha na Vercel. Falta gerar e versionar um arquivo compacto por linha ou instante, como a SPEC prevê.
