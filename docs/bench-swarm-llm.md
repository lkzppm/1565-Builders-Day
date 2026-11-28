# Benchmark: o enxame com modelo, numa região

Rodado em 28/11/2026, 16:57 (sábado à tarde), sobre a frota ao vivo da SMTR lida em `/api/traffic` do deploy, na **Zona Norte**. Modelo `claude-opus-5-5` em todos os níveis: esforço `low` para veículo e linha, `medium` para o regional. Concorrência de 8 chamadas. Números brutos em [`bench-swarm-llm.json`](bench-swarm-llm.json).

Como rodar de novo (custa créditos, uns US$ 0,75 com os limites abaixo):

```bash
LIVE_LLM=1 LIVE_LLM_OUT=/tmp/bench pnpm exec vitest run lib/swarm/llm-swarm.bench.live.test.ts
# BENCH_REGION, BENCH_VEHICLES (60), BENCH_LINES (20), BENCH_CONCURRENCY (8)
```

## Como o enxame chama o modelo

As regras continuam montando a árvore a cada leitura e servem de **gatilho**: só um agente que uma regra acordou (veículo parado ou em comboio, linha com achado) faz chamada. A ordem é de baixo para cima: veículos, depois linhas (lendo o que os modelos dos veículos disseram), depois o regional. Os corredores continuam por regra. Código: `lib/swarm/llm-swarm.ts`, `agent-llm.ts`, `regional-llm.ts`.

## O que foi medido (amostra: 60 veículos, 20 linhas, 1 regional)

| Nível    | Chamadas | Válidas | Latência média (p95) | Tokens entrada / saída | US$ por chamada |
| -------- | -------- | ------- | -------------------- | ---------------------- | --------------- |
| Veículo  | 60       | 60      | 3,0 s (5,4 s)        | 1.056 / 141            | 0,0070          |
| Linha    | 20       | 20      | 3,7 s (4,8 s)        | 1.999 / 261            | 0,0132          |
| Regional | 1        | 1       | 11,0 s               | 8.550 / 1.122          | 0,0566          |

81 chamadas em 45 s (107 por minuto com 8 em paralelo), sem erro nem resposta fora do formato. Custo medido: **US$ 0,74**.

## Extrapolação

Na leitura medida, a Zona Norte tinha 485 veículos com linha (77 acordados) e 97 linhas (25 acordadas). A cidade toda tinha 1.577 veículos (237 acordados) e 295 linhas (87 acordadas).

| Cenário                         | Chamadas por leitura | US$ por leitura | US$/hora, leitura a cada 30 s | US$/hora, a cada 5 min | Tempo por leitura (8 em paralelo) |
| ------------------------------- | -------------------- | --------------- | ----------------------------- | ---------------------- | --------------------------------- |
| Zona Norte, só acordados        | 103                  | 0,93            | 111                           | 11                     | ~56 s                             |
| Zona Norte, todos os agentes    | 583                  | 4,75            | 570                           | 57                     | ~4 min                            |
| Cidade, só acordados            | 329                  | 3,10            | 372                           | 37                     | ~2,4 min                          |
| Cidade, todos os agentes        | 1.877                | 15,28           | 1.833                         | 183                    | ~12 min                           |

## Leitura dos números

- **O gatilho por regra é o que torna isso viável**: corta 82% das chamadas da cidade (329 contra 1.877).
- **A cada 30 s não fecha**: com 8 em paralelo, uma leitura da Zona Norte leva ~56 s, mais que o intervalo do GPS. Para manter a cadência: subir a concorrência (16 a 32, dentro do limite de taxa da conta) e rodar as regiões em paralelo, ou rodar o modelo a cada 5 min e deixar as regras a cada 30 s.
- **O valor por nível não é igual.** O agente de veículo quase só repete o achado da regra com a hora ("em comboio a 260 m, sábado à tarde"): tem pouca informação para pensar. O de linha já separa "problema da linha" de "problema da via" e manda segurar só um dos dois ônibus colados. O regional liga os comboios de várias linhas ao corredor de Madureira. Veículo é onde se gasta mais (60% das chamadas) e se ganha menos.
- **A amostra pega os piores primeiro** (estado mais grave), então o custo médio deve estar um pouco acima do de uma leitura típica. O sábado à tarde tem menos frota que um dia útil no pico: num dia útil a contagem de acordados deve ser maior.
- Preço usado: US$ 4 por milhão de tokens de entrada e US$ 20 de saída (o raciocínio conta como saída). O prompt de sistema é curto demais para o cache de prompt valer.

## Cidade inteira, 3 minutos seguidos

Rodado em 28/11/2026, 17:05 a 17:08 (sábado), sobre a frota ao vivo: as cinco regiões em paralelo, 6 chamadas por região (30 ao mesmo tempo), **todos** os agentes acordados, sem limite. Leituras seguidas da frota durante 3 min. Números brutos em [`bench-city-llm.json`](bench-city-llm.json); teste em `lib/swarm/llm-city.bench.live.test.ts`.

| Leitura | Frota | Chamadas | Tempo   | US$  |
| ------- | ----- | -------- | ------- | ---- |
| 17:05   | 1.679 | 303      | 95,7 s  | 2,92 |
| 17:06   | 1.767 | 291      | 65,2 s  | 2,81 |
| 17:07   | 1.757 | 129      | cortada pelo prazo | 0,96 |

- **723 chamadas, 723 válidas, nenhum erro nem limite de taxa** (até 470 por minuto). Custo total: **US$ 6,69**.
- Uma leitura completa da cidade: **~297 chamadas, US$ 2,86, 65 a 96 s**.
- Latência p50 / p95: veículo 2,9 s / 5,6 s; linha 3,6 s / 5,6 s; regional 15 s / 31 s. O regional é o gargalo: ele espera todos os níveis de baixo e é a chamada mais longa.
- Projeção por hora: US$ 128 rodando sem parar (uma leitura a cada ~80 s), US$ 34 a cada 5 min, US$ 11 a cada 15 min.
- Onde o modelo discordou da regra: em 7 das 10 leituras regionais o modelo deu "atenção" ou "crítico" onde a regra dizia outra coisa, quase sempre por juntar comboios de várias linhas no mesmo eixo (Engenho de Dentro–Madureira–Cascadura, Campo Grande, Rio Comprido), que a regra por corredor não junta.
