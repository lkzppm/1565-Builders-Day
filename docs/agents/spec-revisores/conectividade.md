# Como se conectar aos agentes de Linha e Rota

Tudo sai de um arquivo: `engine/agentes/index.ts`. Os agentes rodam no servidor. Sem cliente (`cliente: null`, sem chave) devolvem o resultado da regra e nunca derrubam quem chamou. **Nenhum deles foi testado com IA real**; os testes usam modelo simulado.

| Agente | Chamada | Entra | Sai |
| --- | --- | --- | --- |
| Linha de ônibus | `revisarLinha(entrada, opcoes)`; um tick inteiro: `revisarTick` | relatório da Linha, relatórios dos ônibus (`conectar`), dados da linha | `{ envelope, registros }` |
| Rota (só ônibus) | `revisarRota(entrada, opcoes)` | um corredor de `relatoriosRota`, relatórios das linhas filhas, `() => lerCorredor(instante, relatorio)` | `{ envelope, parecer, registros }` |
| Linha de metrô | `revisarLinhaMetro(entrada, opcoes)` | `EntradaMetro` | `{ resposta, registros }`; `resposta` é `null` sem parecer aceito |

`opcoes`: `{ cliente: new Anthropic() | null }`. Modelos: Linha e metrô `claude-haiku-5-5` (`AGENTE_MODELO_LINHA`), Rota `claude-sonnet-5-5` (`AGENTE_MODELO_ROTA`).

`Envelope`: `{ relatorio, autor: "regra" | "llm:<modelo>", verificacao, atrasado }`. `registros` é o log do que o agente leu e decidiu.

## Ordem em um tick

1. Ônibus entrega os relatórios; `conectar(relatorioDaLinha, relatorios)` separa os filhos de cada linha.
2. `revisarTick` revisa as linhas.
3. `revisarRota`, com `linhas` = os `envelope.relatorio` do passo 2 indexados por `agente`. Nos dados reais (`principal-a`, 14h00Z), as 55 linhas filhas dos corredores tinham relatório da Linha com o mesmo id.
4. Os envelopes sobem ao Regional.

`revisarRota` não tem teto por tick: quem chama limita quantos corredores revisa. `rota:rede` não é revisada.

## O que cada colega liga

| Quem | Liga | Contrato |
| --- | --- | --- |
| **Caio** (Ônibus com IA) | função `acordar(id, pergunta)` em `opcoes` de `revisarLinha`, devolvendo o `Relatorio` do ônibus no mesmo tick | [interface-onibus.md](interface-onibus.md). Sem `diagnostico_base: "real"`, o diagnóstico não chega à Linha |
| **Gerador do metrô** (dono a definir) | monta `EntradaMetro`: `linha`, `sentido`, `tick`, `estacoes` em ordem, `medidas` e duas leituras, `intervalos(estacao)` e `trensEntre(de, ate)` | tipos `LeituraEstacao` e `LeituraTrens`. Trem parado há 300 s ou mais é o mínimo para `trecho_interrompido` (valor assumido, a ficha não define) |
| **Pedro** (dados e Regional) | recebe os `envelope.relatorio` de Linha e Rota | `Relatorio` de `engine/types.ts`, sem mudança |
| **Lucas** (tela) | consome `Envelope` e `montarSwarm(tick, linhas.map(paraMapa))`; a chamada e a tela são dele | `lib/swarm/types.ts`. `paraMapa` cobre só a Linha de ônibus |

## O que ainda não existe

- Nenhum gerador entrega `EntradaMetro`: a Linha de metrô é esqueleto testado com leituras montadas no teste.
- Não há consulta a um trem individual (o Agente Metrô não tem dono) nem Rota combinando ônibus e metrô.
- A Rota não consulta o metrô e não pergunta ao Ônibus.

## Rodar tudo simulado, sem chave

`pnpm exec vitest run engine/simulado --disableConsoleIntercept`

| Peça simulada (`engine/simulado/`) | O que é real e o que é inventado |
| --- | --- |
| `modelo.ts` | **Não é IA.** Roteiro fixo: uma chamada de ferramenta e um veredito por regra. Assina `simulado` no `autor` e no registro |
| `onibus.ts` | Posições gravadas do dataset são reais. O relatório de regra é mínimo (o real é o `engine/onibus` de Pedro) e o diagnóstico sai de regra, nas listas e campos da ficha de Caio. Quando o código dele chegar, substitui este arquivo |
| `metro.ts` | Estações e traçado reais; trens do gerador do mapa (`lib/traffic/metro.ts`), com intervalo fixo e sem problema injetado |

Nada disso é exportado por `engine/agentes/index.ts`. **Não ligar no deploy:** resultado fixo apresentado como ao vivo desclassifica, e o evento exige agente de IA de verdade. Os vereditos simulados não medem qualidade nenhuma. A parte sobre dados gravados só roda onde existe `data/cache` (no CI é pulada).

Não usados da branch de Caio: os arquivos `data/metro/` (o gerador do mapa já traz estações e traçado) e o rascunho do prompt, que é do agente dele.
