# Agente Linha Metrô

Segue `docs/agents/TEMPLATE.md`. Modos de transporte e regras do dado simulado: `docs/SPEC.md` seção 11. Estado do trabalho: `docs/agents/status-onibus-metro.md`.

**Proposta de 28/11, 13h. Ainda não implementada.** Separada da Linha Ônibus (`linha.md`): cada uma só conversa com veículos do próprio modo, e as duas respondem à Rota.

## Ficha

| Campo | Valor |
| --- | --- |
| **Nível** | linha, modo metrô |
| **Escopo (chave)** | linha 1, 2 ou 4 + sentido (agente `linha:metro:<1\|2\|4>:<sentido>`) |
| **Dono no time** | a definir |
| **Pai** | Rota |
| **Filhos** | Agentes Metrô dos trens da linha (`consultar_filho` só aceita esses) |
| **Pergunta que responde** | Os trens estão bem espaçados, o trecho está operando, e quando passa o próximo trem nesta estação? |
| **Entradas** | Posições dos trens (gerador simulado); estações e traçados reais; intervalo planejado e horário de operação (parâmetros públicos citados no README) |
| **Ferramentas** | `intervalos(estacao)`, `trens_entre(estacao_a, estacao_b)`, `consultar_filho(trem, pergunta)`, `propor_diretiva` limitada a `avisar_publico` |
| **Decisões próprias** | Diagnóstico da linha; responder à Rota se um trecho está operando e qual o próximo trem numa estação |
| **Acorda quando** | Consulta da Rota (ao montar uma viagem de A a B com trecho de metrô) ou gatilho da regra (intervalo acima do limiar, trem parado) |
| **Saídas** | Relatório com estado da linha e, por estação pedida, próximo trem; sempre `fonte: "simulado"` |
| **Métrica** | Sem nota de precisão. Teste: reconhece os problemas injetados pelo gerador |
| **Agente LLM** | `claude-haiku-5-5`, effort `medium` (como a Linha Ônibus), até 8 ferramentas e 20 s |
| **Relatório de regra** | Intervalo por estação de referência, trens ativos, alertas pelos limiares |

## Ferramentas

| Ferramenta | Devolve |
| --- | --- |
| `intervalos(estacao)` | Passagens recentes na estação e intervalos, comparados com o planejado |
| `trens_entre(estacao_a, estacao_b)` | Trens no trecho e há quanto tempo cada um está ali |
| `consultar_filho(trem, pergunta)` | Relatório do Agente Metrô daquele trem |
| `propor_diretiva("avisar_publico", ...)` | Aviso ao passageiro. A SMTR não comanda trens: não há `segurar` nem `injetar` no metrô |

## Resposta do modelo

`diagnostico` ∈ `normal`, `intervalo_aberto`, `trens_agrupados`, `linha_lenta`, `trecho_interrompido`, `inconclusivo`.

## Uso na viagem de A a B (decisão de 28/11)

Ao montar uma opção com trecho de metrô, a Rota consulta esta Linha: "o trecho Estácio→Botafogo está operando? quando passa o próximo trem em Estácio?". Trecho interrompido faz a Rota descartar ou rebaixar a opção. O trecho de metrô aparece para o passageiro sempre como **simulado**.

## Cortes, se faltar tempo

1. `trens_agrupados`.
2. Demanda por estação.
3. LLM desta Linha: a Rota lê o relatório de regra direto.
