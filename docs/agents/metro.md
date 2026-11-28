# Agente Metrô

Segue `docs/agents/TEMPLATE.md`. Modos de transporte, fontes e regras do dado simulado: `docs/SPEC.md` seção 11. Estado do trabalho: `docs/agents/status-onibus-metro.md`.

**Proposta de 28/11, 13h. Ainda não implementada.** No uso escolhido para a demo (passageiro planejando viagem de A a B, SPEC seção 11), quem responde à Rota é a Linha Metrô; este agente é **quase só regra**.

## Ficha

| Campo | Valor |
| --- | --- |
| **Nível** | veículo, modo metrô |
| **Escopo (chave)** | um trem simulado (agente `metro:<linha>:<trem>`) |
| **Dono no time** | a definir |
| **Pai** | Linha Metrô (`linha:metro:<1\|2\|4>`) |
| **Pergunta que responde** | Onde está este trem e quando chega às próximas estações? |
| **Entradas** | Posição do trem no tick, vinda do gerador simulado; estações e traçados reais (`data/metro/`, DATA.RIO; ou `lib/traffic/metro-lines.json`, OpenStreetMap, ver SPEC seção 11) |
| **Posição** | Por **trecho entre estações** ("entre Estácio e Central, a 60%"), como os circuitos de via do metrô real; no subsolo não há GPS. Não projeta em traçado |
| **Ferramentas do LLM** | `ver_percurso(minutos)`, `ver_estacao(estacao)`, `ver_ocorrencias()` e `ver_lotacao_trem()` (abaixo) |
| **Decisões próprias** | Diagnóstico do trem, dentro da lista fixa abaixo |
| **Acorda quando** | Só quando a Linha Metrô pergunta sobre um trem parado sem explicação. Nos outros casos, relatório de regra |
| **Saídas** | Relatório com posição e ETA às próximas estações, sempre com `fonte: "simulado"` |
| **Métrica** | **Sem nota de precisão**: não há gabarito de chegada de trem. Teste: o agente reconhece os problemas que o gerador injetou? Isso testa o fluxo, não a realidade |
| **Agente LLM** | `claude-haiku-5-5`, effort `low`, até 4 chamadas de ferramenta e 10 s |
| **Relatório de regra** | Posição, ETA pela tabela simulada e alerta de trem parado acima do limiar |

## Ferramentas

Mesmas regras do Ônibus: só leem, T fixo, `evidencia_id`, `dado_ate`, `situacao` (`ok` ou `sem_dado`).

| Ferramenta | Pergunta | Devolve |
| --- | --- | --- |
| `ver_percurso(minutos: 5 \| 10 \| 20)` | Está mais lento que o normal, e onde? | Estações e trechos percorridos, com tempo observado contra o típico simulado |
| `ver_estacao(estacao)` | A parada longa tem explicação na estação? | Integrações (trem, ônibus, BRT, VLT), se é estação de transferência entre linhas, demanda relativa (só se a licença das planilhas for confirmada). Dado real (DATA.RIO). Só aceita estações da linha do trem |
| `ver_ocorrencias()` | Há falha que explica o atraso? | Ocorrências do gerador na linha: falha de sinal, porta, pessoa na via, com trecho e início |
| `ver_lotacao_trem()` | O trem está cheio? | Lotação por carro, calibrada pelo fluxo médio por dia útil de cada linha (DATA.RIO) |

Operação simulada pelo **mesmo gerador do mapa** (`lib/traffic/metro.ts`, Lucas), para o trem do mapa e o do agente não divergirem (a combinar com ele).

## Resposta do modelo

`diagnostico` ∈ `normal`, `retido_na_estacao`, `parado_entre_estacoes`, `lento`, `fora_de_operacao`, `inconclusivo`. Não existem `desvio`, `tracado_errado` nem `sinal_ruim`: trem não sai do trilho, e a lista é travada pelo schema em código. Demais campos como no Ônibus (`confianca`, `evidencias`, `explicacao`).

## Regras específicas

- Todo dado de operação é simulado e rotulado como tal (SPEC seção 11). Nunca apresentado como ao vivo nem como dado da MetrôRio.
- A SMTR não comanda trens: este agente não recebe diretiva de frota.
