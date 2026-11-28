# Agentes com modelo no enxame: desenho, benchmark e resultados

Escrito em 28/11/2026, 17h10, na branch `feat/regional-llm`. Os números foram medidos neste dia, sobre a frota ao vivo da SMTR (`/api/traffic` do deploy), num sábado à tarde. Números brutos: `docs/bench-swarm-llm.json` (uma região) e `docs/bench-city-llm.json` (a cidade). Relatório curto: `docs/bench-swarm-llm.md`. Onde este arquivo e o código divergirem, vale o código.

## Estado (28/11/2026, 17h40)

**No ar no `/painel`, só nos níveis linha e regional.** A rota `POST /api/swarm/llm` (`app/api/swarm/llm/route.ts`, lógica em `lib/swarm/llm-live.ts`) lê a frota com `pinSnapshot`, monta o enxame por regras e roda `runLlmSwarm` nas cinco regiões em paralelo com `caps: { veiculo: 0, linha: 25 }`, 1 regional e 6 chamadas ao mesmo tempo por região. O painel (`components/painel/use-swarm-llm.ts`) pede uma leitura ao abrir, a cada 5 min e pelo botão "Ler com o modelo", e aplica a leitura por cima das regras com `applyLlmReading` (`lib/swarm/llm-reading.ts`).

- **O nível veículo ficou desligado:** era 59% do custo no benchmark da cidade e quase só repetia o achado da regra com a hora. Sem ele, a leitura da cidade fica em cerca de US$ 1,40 (~US$ 17/h com a tela aberta e uma leitura a cada 5 min).
- **Trava de custo por instância:** no máximo um início de rodada a cada 5 min, mesmo que a rodada falhe ou seja cancelada; nesse intervalo a rota devolve a última leitura (ou 429 se não houver nenhuma). Pedidos durante uma rodada esperam a mesma rodada; ela só é cancelada quando ninguém mais espera. Prazo interno de 240 s (`maxDuration` 300).
- **Gatilho com a leitura anterior:** a instância guarda a última frota que leu e a passa ao `buildSwarm`, porque um veículo parado acorda a sua linha. Como as rodadas são de 5 em 5 min, "parado" ali quer dizer "não andou desde a última leitura do modelo", mais estrito que os 30 s do painel.
- **Sem chave ou com erro da API**, a tela segue só com as regras e mostra um aviso curto. Com `AGENT_MODE=mock`, a rota devolve uma leitura simulada (autor `simulacao`), marcada como "simulação (sem modelo)".
- O custo e o tempo de cada leitura vêm na resposta (`costUsd`, `calls`, `startedAt`/`finishedAt`) e aparecem no painel de relatórios e no cartão do agente.

## A pergunta de partida

Os robôs do mapa (veículo, linha, corredor, regional) **não chamavam modelo**: são regras sobre o GPS em `lib/swarm/build-swarm.ts`, com `author: "regra"`. Só o analista e o revisor do `/painel` (`lib/agent/`) usavam o Claude. A pergunta foi se pôr um modelo nos robôs melhora o resultado, e quanto custa em escala.

A tese que guiou o desenho: **as regras medem, o modelo entende.** Contas sobre números (parado, comboio, mediana, parcela lenta) a regra faz melhor, mais barato e de forma testável. O modelo entra onde a regra não alcança: juntar achados que parecem coincidência, pesar contexto de fora (clima, eventos, relatos de cidadãos), separar causa de sintoma e dizer o que fazer. Por isso ele recebe os **achados das regras**, não o GPS bruto.

## Desenho

- **A árvore por regras continua sendo montada a cada leitura** e serve de **gatilho**: só um agente que uma regra acordou (veículo parado ou em comboio, linha com achado) chama o modelo. Um escopo sem gatilho não chama, como no motor do time.
- **De baixo para cima, numa região:** veículos acordados, depois linhas acordadas (lendo o que os modelos dos veículos disseram), depois o regional. **Corredores continuam por regra.**
- **Limites:** teto de chamadas por nível (o mais grave primeiro) e um número fixo de chamadas ao mesmo tempo, para uma leitura ruim não estourar a conta.
- **Saída estruturada** (zod) em todo nível. Diretivas só valem para ids que existem no resumo; o resto é descartado.
- **Modelo:** `claude-opus-5-5` em todos os níveis, raciocínio adaptativo, esforço `low` para veículo e linha, `medium` para o regional, fallback do servidor em caso de recusa.
- O agente que leu com modelo passa a ter `author: "llm:claude-opus-5-5"`, que a UI já sabe mostrar.

| Nível    | Recebe                                                                   | Devolve                                                     |
| -------- | ------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Veículo  | achado da regra, velocidade, lugar mais próximo, hora, pergunta da linha | estado, resumo, causa provável, confiança, resposta à linha |
| Linha    | relatórios dos veículos (até 30), achado da regra, pergunta do corredor  | estado, resumo, padrão, até 3 diretivas a veículos          |
| Regional | corredores, linhas em alerta (até 40), mensagens do ramo, hora, contexto | estado, resumo, padrão, até 3 hipóteses, até 3 diretivas    |

Código: `lib/swarm/llm-swarm.ts` (orquestração), `agent-llm.ts` (veículo e linha), `regional-brief.ts` e `regional-llm.ts` (regional), `llm-call.ts` (chamada, tokens e preço).

## Os três testes

1. **Região de exemplo** (`regional-sample.ts`, sintética): Zona Norte, sexta 18h10, Madureira com 4 linhas lentas e comboios, Penha fluindo, um relato de rua alagada (inventado) e alerta de chuva. Uma chamada real do regional, ~15 s.
2. **Uma região ao vivo:** Zona Norte, amostra de 60 veículos, 20 linhas e 1 regional, 8 chamadas ao mesmo tempo. 81 chamadas em 45 s, US$ 0,74.
3. **A cidade ao vivo, 3 min seguidos:** as cinco regiões em paralelo, todos os agentes acordados, sem teto, 30 chamadas ao mesmo tempo, leitura após leitura. 723 chamadas, US$ 6,69.

## Resultados

### Confiabilidade

- **805 chamadas no total, todas válidas**: nenhum erro, nenhuma resposta fora do formato, nenhum limite de taxa.
- Pico de **470 chamadas por minuto** com 30 ao mesmo tempo.

### Escala (cidade, sábado à tarde)

- **1.679 a 1.767 ônibus** por leitura; **~300 agentes acordados** chamam o modelo.
- O gatilho por regra **corta 82% das chamadas** (329 contra 1.877 se todo agente chamasse).
- **Uma leitura completa da cidade: ~297 chamadas, 65 a 96 s.** Uma rodada a cada 30 s (o ritmo do GPS) não cabe; a cada 5 min sobra tempo.

| Leitura | Ônibus | Chamadas | Tempo              | US$  |
| ------- | ------ | -------- | ------------------ | ---- |
| 17:05   | 1.679  | 303      | 96 s               | 2,92 |
| 17:06   | 1.767  | 291      | 65 s               | 2,81 |
| 17:07   | 1.757  | 129      | cortada pelo prazo | 0,96 |

### Latência e custo por chamada (cidade, 723 chamadas)

| Nível    | Chamadas | p50   | p95   | Tokens entrada / saída | US$ por chamada | Parte do custo |
| -------- | -------- | ----- | ----- | ---------------------- | --------------- | -------------- |
| Veículo  | 548      | 2,9 s | 5,6 s | 1.057 / 150            | 0,007           | 59%            |
| Linha    | 164      | 3,6 s | 5,6 s | 1.916 / 252            | 0,013           | 31%            |
| Regional | 11       | 15 s  | 31 s  | 6.962 / 1.523          | 0,058           | 10%            |

O regional é o gargalo de tempo: ele espera os níveis de baixo e é a chamada mais longa.

### Custo projetado, cidade inteira

| Cadência do modelo         | US$ por hora |
| -------------------------- | ------------ |
| Sem parar (~1 a cada 80 s) | 128          |
| A cada 1 min (não cabe)    | 172          |
| A cada 5 min               | 34           |
| A cada 15 min              | 11           |

Uma leitura da cidade custa **US$ 2,86**. Preço usado: US$ 4 por milhão de tokens de entrada e US$ 20 de saída (o raciocínio conta como saída). O prompt de sistema é curto demais para o cache de prompt valer.

Na região sozinha (teste 2), a extrapolação deu: Zona Norte só com acordados, 103 chamadas, US$ 0,93 e ~56 s por leitura com 8 em paralelo; com todos os agentes, 583 chamadas, US$ 4,75 e ~4 min.

### Qualidade: onde o modelo acrescenta

- **Regional, o maior ganho.** Discordou da regra em **7 de 10 leituras regionais**, sempre com motivo concreto: juntou comboios de várias linhas no mesmo eixo, o que a regra por corredor não faz. Exemplos ao vivo: Engenho de Dentro–Madureira–Cascadura com comboios de 9 linhas; Campo Grande com a 838 tendo 11 de 16 ônibus colados; Rio Comprido com comboios das linhas 426 e 133; Copacabana com 67% lentos, que ele subiu de atenção para crítico.
- **Contexto externo muda a decisão.** No exemplo com chuva, ligou a lentidão ao relato de alagamento, usou Penha fluindo para concluir que o problema era local e **contrariou a regra**: em vez de "segurar o ônibus no ponto", recomendou desvio, porque o comboio era efeito do bloqueio. Pediu ainda para vigiar Penha, que receberia o desvio.
- **Linha, ganho real.** Separa "intervalo desfeito" de "via travada" e manda segurar só um dos dois ônibus colados (o de trás), deixando o da frente seguir. Rebaixa o estado quando só parte da frota está colada.
- **Veículo, ganho baixo.** Quase só repete o achado da regra com a hora ("em comboio a 260 m, sábado à tarde"); um veículo sozinho tem pouca informação para pensar. É onde se gasta mais e se ganha menos.

## Recomendação

1. **Regras a cada 30 s, modelo a cada 5 min**, e só nos níveis **linha e regional**. Fica bem abaixo dos US$ 34/h, porque o veículo (59% do custo) sai.
2. Se o veículo ficar, dar a ele algo para pensar (relatos de passageiros perto, histórico do próprio veículo); sem isso ele não paga o custo.
3. Para a cadência apertar, rodar as regiões em paralelo e subir as chamadas simultâneas, dentro do limite de taxa da conta.
4. Alimentar o `contexto` do regional com os relatos do `/mapa` e uma fonte de clima: foi o que mais mudou a decisão no teste de exemplo.

## Ressalvas

- Medido num **sábado à tarde**. No pico de um dia útil haverá mais agentes acordados e custo maior.
- A amostra do teste 2 pega os piores casos primeiro; o custo médio por chamada pode estar um pouco alto.
- O relato de alagamento e o alerta de chuva do exemplo são **inventados**. No benchmark ao vivo não havia contexto externo.
- **No painel, só linha e regional.** Veja "Estado" no topo: a rota e o hook existem, o veículo ficou de fora.
- A qualidade foi lida à mão nos exemplos guardados; não há um conjunto de avaliação com gabarito.

## Como reproduzir

Os testes ao vivo custam créditos e ficam desligados sem `LIVE_LLM=1`; a chave vem de `.env.local`.

```bash
# Região de exemplo: uma chamada (~US$ 0,06)
LIVE_LLM=1 LIVE_LLM_OUT=/tmp/x.json pnpm exec vitest run lib/swarm/regional-llm.live.test.ts
# Uma região ao vivo, com amostra (~US$ 0,75)
LIVE_LLM=1 LIVE_LLM_OUT=/tmp/bench pnpm exec vitest run lib/swarm/llm-swarm.bench.live.test.ts
# A cidade ao vivo por 3 min (~US$ 7)
LIVE_LLM=1 LIVE_LLM_OUT=/tmp/bench pnpm exec vitest run lib/swarm/llm-city.bench.live.test.ts
```

Variáveis: `BENCH_REGION`, `BENCH_VEHICLES`, `BENCH_LINES`, `BENCH_CONCURRENCY`, `BENCH_WINDOW_S`, `BENCH_FEED`.
