# Variáveis dos revisores

**"Ganho medido"** só vale quando há número obtido neste repositório. Hoje, quase nenhuma variável tem ganho medido. Para medir: com os cerca de 20 casos julgados por uma pessoa, rodar com e sem a variável e comparar.

## Já calculadas no código de Linha (`engine/linha/`)

| Variável                                                | O que ajuda a separar                    | Onde                            | Ganho                   |
| ------------------------------------------------------- | ---------------------------------------- | ------------------------------- | ----------------------- |
| Intervalo no ponto contra o de referência               | comboio e buraco                         | `detect.ts:15-30`               | não medido isoladamente |
| Persistência do par (180 s ou 5 pontos)                 | comboio duradouro de encontro momentâneo | `detect.ts:21-22`               | não medido              |
| Distância ao terminal                                   | espera normal de problema em rota        | `base.ts:66`, `detect.ts:48-52` | não medido              |
| Cobertura (fração da frota com traçado)                 | falta de dado de falta de ônibus         | `detect.ts:96`, `detect.ts:160` | não medido              |
| Intervalo planejado ativo                               | linha sem plano no horário               | `base.ts:33`                    | não medido              |
| Tempo de trecho contra o típico, com mínimo de amostras | atraso real de variação normal           | `detect.ts:43-46`               | não medido              |
| Distância e duração fora do traçado, deslocamento       | desvio de erro de GPS                    | `detect.ts:54-60`               | não medido              |
| Reforço por outro veículo                               | caso isolado de padrão                   | `replay.ts`                     | não medido              |
| `espera_media_s` = (h/2)(1+CV²)                         | efeito da irregularidade no passageiro   | `agent.ts`                      | não medido              |

Medidas de regularidade: o excesso de espera (espera real média menos a planejada) é usado por TfL e Dublin Bus para serviço frequente ([TfL](https://foi.tfl.gov.uk/FOI-0143-2122/QSI%20Statistics%20Explained%20v2.0%2009.12.13.pdf), [Dublin](https://www.nationaltransport.ie/wp-content/uploads/2023/10/2021-to-2023-Dublin-Bus-Performance-Report-Punctuality-2.pdf); só os resumos da busca foram lidos). Dá para derivá-lo de `espera_media_s` e do intervalo planejado. O `cv` do relatório não deve ser apresentado como o indicador de aderência do TCQSM, que usa o desvio em relação ao intervalo **planejado**. A busca não confirmou limiar padrão de comboio, então nenhum é citado.

## Rota

Desde 28/11, 13h36, `engine/rota/agent.ts` conta como lenta só a linha com 2 ou mais passagens e mediana de 1,5x o típico nos trechos lentos, e pede aviso com 3 ou mais linhas lentas. Antes, bastava passar pelo trecho. Em 20 instantes: pedidos de 68 para 51, sem gabarito para dizer quais eram falsos.

| Variável proposta                                  | O que separa                        | Situação                             |
| -------------------------------------------------- | ----------------------------------- | ------------------------------------ |
| Linhas lentas / linhas com amostra no mesmo trecho | corredor de problema de uma linha   | **feito** (contagem de linhas lentas); efeito acima |
| Veículos distintos lentos                          | um veículo parado de lentidão geral | proposta                             |
| Razão sem a linha mais lenta                       | se uma só linha puxa o agregado     | proposta                             |
| Tempo em ponto contra tempo em movimento           | embarque demorado de trânsito       | proposta; falta ver se o GPS permite |

Já calculadas: índice ao vivo/típico (corte 1,5), mínimo de 3 travessias e de 5 no histórico, atraso mínimo por trecho e por corredor (`agent.ts:11-19`).

## Medições existentes

| Medição                   | Resultado                                                              | O que permite dizer                                                 |
| ------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `rota/eval.ts`, dia 21/11 | erro médio por trecho 18,76 s para 17,74 s (5,45%); erro mediano igual | Tempo ao vivo ajuda pouco a prever; não vender como grande ganho    |
| `linha/teste-causal.ts`   | mesmos eventos com dados truncados em `T0`                             | O caso testado não usou dado futuro                                 |
| `linha/teste-guias.ts`    | 9 de 9 com chegadas oficiais, 6 de 9 com as nossas                     | A conta de intervalos bate; as nossas passagens ainda divergem em 3 |

## Fora

Lotação e passageiros: o dataset não traz.
