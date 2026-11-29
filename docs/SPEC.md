# SPEC: Monitor Inteligente da Mobilidade (Trilha Prefeitura do Rio / SMTR)

Prazo: **17h30 de 28/11**. Time de até 4 pessoas, cada uma dona de um nível. Fichas dos agentes: `docs/agents/{onibus,linha,rota,regional}.md` (contrato em `docs/agents/TEMPLATE.md`).

## 0. Estado atual e estrutura real (atualizado 11h20)

Onde os nomes de arquivo das seções 3 a 6 divergirem desta seção, **vale esta**. Os algoritmos, limiares e contratos das seções 4 e 5 continuam valendo.

**Mudança das 11h35: cada nível é um agente LLM** (seção 3, "Onde entra LLM"). Os algoritmos da seção 4 viram ferramentas, gatilhos e relatório de regra desses agentes; não saem do código.

**Mudança das 12h20: o sistema é autônomo, sem aprovação humana.** Aviso ao público e diretiva de frota são decididos pelo agente Regional e valem sem ninguém aprovar: revisão humana dá trabalho e tem baixa adesão na operação. As travas são de código (verificador, tetos de confiança, restrições da 4.4) e toda decisão fica no log. Isso se afasta do Nível 3 do enunciado, que pede um operador aceitando, rejeitando ou ajustando: ver a decisão em aberto nº 1 (seção 10). Código que ainda segue o desenho antigo e depende do dono do nível: `engine/types.ts` (`aprovado_por`), `engine/regional/allocate.ts` (diretivas `pendente`), `engine/regional/decisions.ts` (exige decisão humana) e `engine/regional/agent.ts` (`aguardando_humano`).

| Caminho | O que é | Estado |
| --- | --- | --- |
| `engine/core.ts` | Leitura de GPS (.xz/.gz em stream) e GTFS, projeção no traçado, regra de disponibilidade (`availableAt`), trilhas por veículo, chegadas observadas | Pronto. Reproduz ~99,5% das chegadas oficiais nos 5 exemplos (`node engine/check-core.ts 629`) |
| `engine/types.ts` | Contratos entre níveis: `Relatorio`, `Evento`, `Diretiva`, `Eta` | Pronto. Só muda com acordo dos 4 donos |
| `engine/build-cache.ts` | Gera `data/cache/gtfs.json` (961 traçados, 7.430 pontos) e `data/cache/tracks-<dia>.jsonl` (trilhas projetadas dos 3 sábados do histórico, dos 2 do caso principal e do adicional) | Pronto. `node engine/build-cache.ts all` leva ~30 s |
| `engine/onibus/`, `engine/linha/`, `engine/rota/`, `engine/regional/` | Um diretório por nível, um dono por diretório. Ninguém edita a pasta do outro | Em construção |
| `data/` | Dataset e cache (gitignored). Cada pessoa baixa e gera localmente | |
| `entregas/` | Os 4 CSVs de entrega | Em construção |
| `docs/agents/TEMPLATE.md` | Contrato de agente (ficha, relatório, diretiva) | Pronto |
| `docs/agents/BRIEF.md` | Modelo de mensagem para cada pessoa abrir o agente construtor do seu nível | Pronto |
| `engine/agentes/` | Runtime comum dos agentes LLM: `rodarAgente(nivel, escopo, T)`, fila e pool por tick, `consultar_filho` e `propor_diretiva`, verificador, log, relatório de regra quando o agente não roda | A fazer (líder) |
| `app/` | UI Next.js do starter. Importa os módulos de `engine/<nivel>/` nos route handlers | A fazer depois dos engines |

Preparar a máquina (cada pessoa): Node 26+, `xz`, baixar a pasta `mobilidade` do repositório do evento para `data/mobilidade/`, descompactar `referencias/gtfs_schedule.zip` em `data/mobilidade/referencias/gtfs/`, rodar `node engine/build-cache.ts all`.

## 1. Usuário, dor e rubrica

| Usuário | Dor hoje | O que entregamos |
| --- | --- | --- |
| **Operador do CCO da SMTR** | Atraso, comboio, buraco e desvio só são apurados horas depois; não há cruzamento GTFS x GPS em tempo real; não há sugestão de ação | Painel por região: alertas triados com evidência, avisos e realocações já decididos pelos agentes, com ganho estimado e justificativa, tudo registrado. O operador acompanha e audita; não precisa aprovar nada |
| **Passageiro** | No ponto, não sabe quando o próximo ônibus chega; apps mostram a tabela | Tela "ponto + linha" com ETA real, e "de A a B": qual linha/veículo pegar, com ETA e 1 baldeação |

| Critério (peso) | Como pontuamos |
| --- | --- |
| Impacto Real (30) | Nota de previsão medida (% dentro de 2 min) acima de 46% nos dois casos; alerta em até 2 min; painel do operador utilizável como está |
| Fluxo Agêntico (20) | 4 níveis de agentes LLM; cada um escolhe as próprias ferramentas e só fala com o pai e os filhos; verificador em código em todo nível; aviso e diretiva de frota decididos pelos agentes, sem aprovação humana; log append-only de cada chamada e de cada decisão |
| Produto (15) | Dois fluxos testáveis sem ajuda (seção 9), horário simulado sempre visível |
| Engenharia (15) | Mesmo engine no build e no deploy, regra de disponibilidade aplicada, testes nos 5 exemplos, dado sujo tratado (seção 4.0) |
| Ideia (10) / Apresentação (10) | Hierarquia ônibus→linha→rota→regional; fecha o ciclo detectar → decidir → alocar; honestidade sobre o que é estimativa |

## 2. Entregáveis

| Item | Arquivo / local | Obrigatório | Dono |
| --- | --- | --- | --- |
| Previsões caso principal (42.480 pedidos, **nenhum em branco**) | `entregas/previsoes-caso-principal.csv` | Sim | Ônibus |
| Previsões caso adicional (226 pedidos, linha 371) | `entregas/previsoes-caso-adicional.csv` | Sim | Ônibus |
| Eventos | `entregas/eventos.csv` | Pesa | Linha |
| Decisões de triagem | `entregas/decisoes.csv` | Pesa (ver decisão em aberto nº 1) | Regional |
| Deploy público (Vercel) | link no README | Sim, sem ele desclassifica | Regional/UI |
| README do time (campos do README geral + exemplo de teste) | `README.md` | Sim | líder |
| Bônus GTFS-realtime | `/api/gtfs-rt/{trip-updates,vehicle-positions,alerts}` | Não (corte nº 1) | Rota |

Formatos (copiados de `referencias/modelo-*.csv`; UTC ISO com `Z`; identificadores sempre texto):

- Previsões: `feita_em,id_veiculo,stop_id,chegada_prevista`. Copiar as 3 chaves do arquivo de pedidos.
- Eventos: `id_evento,detectado_em,tipo,servico,id_veiculo,stop_id,descricao,evidencia,confianca,modelo_detector`. `tipo` ∈ atraso, viagem_nao_saiu, desvio, comboio, buraco. `modelo_detector` = nome da regra, ex.: `regra-intervalo-v1`.
- Decisões: `id_evento,avaliado_em,modelo_triagem,confianca_triagem,recomendacao,texto_sugerido,justificativa,decisao_humana,operador,decidido_em,texto_final`. `recomendacao` ∈ avisar, nao_avisar. `decisao_humana` ∈ aceitou, rejeitou, ajustou. As quatro últimas colunas são do modelo da organização; o produto, autônomo, não as preenche (decisão em aberto nº 1).

## 3. Arquitetura

Stack: **engine em TypeScript sem dependências** (`engine/`, Node 26 executa `.ts` nativo; exceção: `engine/agentes/` usa `@anthropic-ai/sdk`) + app Next.js 16 do starter. O mesmo código do engine roda (a) em lote na máquina local, para gerar artefatos e CSVs, e (b) dentro dos route handlers no deploy. Python só para medir (`scripts/avaliar_previsao.py` do dataset).

```
data/mobilidade/ (gitignored: GPS .xz/.gz, GTFS zip, histórico)
   │  leitura via `xz -dc` / `gzip -dc` em stream, linha a linha
   ▼
engine/build/*.ts  (lote, local)                    engine/core/*.ts (puro, sem I/O)
   ├─ gtfs.ts      → artifacts/gtfs/*.json           ├─ geo.ts       projeção no shape
   ├─ historico.ts → artifacts/trechos.json          ├─ eta.ts       ETA por trecho
   ├─ replay.ts    → artifacts/replay/<regiao>.json  ├─ eventos.ts   detectores
   └─ entrega.ts   → entrega/previsoes-*.csv         ├─ rota.ts      grafo A→B
                                                     └─ alocacao.ts  guloso de frota
   ▼ artefatos compactos commitados
app/api/*  (route handlers: importam engine/core, calculam no tick pedido)
   ▼
app/(cco|passageiro)  UI com relógio simulado
```

### Ao vivo x replay (regra 6: resultado fixo apresentado como ao vivo desclassifica)

| Coisa | Natureza | Como aparece na UI |
| --- | --- | --- |
| Posições de GPS | **Replay** do sábado A (03/01/2026, 10h00–11h10, data trocada pela organização) | Faixa fixa no topo: "REPLAY · horário simulado 10:42 · sábado A"; controle de pausa e velocidade |
| Tempo típico por trecho, shapes, pontos, headway planejado | Pré-computado no build | Rotulado "histórico (3 sábados)" |
| Projeção no shape de cada registro | Pré-computada no build (campo `s` no replay) | não é exibida como cálculo ao vivo |
| ETA, eventos, relatórios, rota A→B, alocação | **Calculados na requisição** pelo engine, a partir do replay filtrado por `tick` | resposta traz `calculado_em` (relógio real) e `tick` |
| Agentes LLM (4 níveis) | **Chamadas reais** à API no tick, só para os escopos que acordaram | cada relatório mostra autor (modelo ou regra), latência e ferramentas chamadas |
| Decisão do agente Regional (avisar ou não, diretiva de frota) | **Real**, tomada pelo modelo no tick, sem aprovação humana | gravada com modelo, confiança, justificativa e resultado do verificador |
| Efeito de uma realocação | **Estimativa** (o replay não muda o passado) | rotulado "ganho estimado", nunca como resultado |

Regra de disponibilidade em todo cálculo no tick `T`: só registros com `datetime < T` **e** `minuto_utc` de minuto anterior a `T`. Uma única função `disponiveis(replay, T)` em `engine/core/tempo.ts`; ninguém filtra por conta própria.

### Onde entra LLM: um agente por nível (mudança das 11h35)

Decisão do time: os padrões que levam à melhor ação (comboio de terminal ou de rua, lentidão do corredor ou de uma linha, desvio coletivo, qual veículo segurar) são complexos demais para regra fixa. Cada nível passa a ser um **agente LLM**: um modelo que escolhe as próprias ferramentas e decide. O código não sai, muda de papel: vira as **ferramentas** (medem), os **gatilhos** (acordam o agente), o **verificador** (barra número inventado) e o **relatório de regra** (quando o agente não roda ou falha).

| | Ônibus | Linha | Rota | Regional |
| --- | --- | --- | --- | --- |
| Instâncias | 1 por `id_veiculo` | 1 por `servico+sentido` | 1 por corredor | 1 por região |
| Modelo padrão (`AGENTE_MODELO_<NIVEL>`) | `claude-haiku-5-5`, effort `low` | `claude-haiku-5-5`, effort `medium` | `claude-sonnet-5-5`, effort `medium` | `claude-opus-5-5`, effort `medium` |
| Decide | estado do veículo (terminal, parado de verdade, desvio, sinal ruim) e qual correção de ETA aplicar | quais candidatos a evento são reais, a confiança, o que pedir ao pai | se a lentidão é do corredor ou de uma linha, fundir alertas, o que pedir | triagem, aviso ao público, quais diretivas emitir |
| Acorda quando | gatilho da ficha ("Escala quando") ou consulta da Linha | candidato ≥ 0,4, filho em `atencao`/`critico` ou consulta do pai | gatilho do corredor ou linha filha em `atencao` | todo tick |
| Limite por chamada | 4 ferramentas, 10 s | 8 ferramentas, 20 s | 8 ferramentas, 20 s | 10 ferramentas, 30 s |

**A hierarquia é imposta pelo código, não pelo prompt.** Cada agente recebe só as ferramentas de medição do próprio escopo e duas de comunicação:

- `consultar_filho(id, pergunta)`: acorda o agente filho (se ele ainda não rodou no tick) e devolve o `Relatorio` dele. Só aceita ids que estão em `filhos` do escopo.
- `propor_diretiva(para, acao, parametros, motivo)`: registra uma diretiva para um filho. Não há aprovação humana: diretiva de frota e aviso ao público passam pelo verificador em código e, aprovados, valem a partir do tick seguinte (`aprovado_por: "auto"`); reprovados, são descartados e ficam no log com o motivo.

Não existe ferramenta para falar com o avô, com um irmão ou com outro escopo. O relatório final é a única coisa que sobe.

**Por que escala para muitos veículos, rotas e regiões.**

1. **Custo proporcional às anomalias, não à frota.** Escopo sem gatilho e sem consulta não chama o modelo: devolve o relatório de regra (`autor: "regra"`). Na Zona Norte (268 ônibus, 31 linhas) a maior parte da frota fica em regra num tick normal; acorda quem o gatilho marcou.
2. **Teto por tick e fila por prioridade.** Teto inicial por região e tick: 40 ônibus, 20 linhas, 8 corredores, 1 regional. Fila ordenada por `confianca × w_ℓ`. Pool de 16 chamadas em paralelo. Orçamento de 45 s por tick: quem não terminou entra como relatório de regra marcado `atrasado`. Os tetos são ponto de partida; calibrar com o custo e a latência medidos.
3. **Regiões independentes.** Cada região é uma árvore separada: mais regiões = mais workers, sem coordenação entre eles. Corredor que cruza regiões fica na região com mais linhas nele.
4. **Cache de prompt por nível.** Todos os agentes de um nível compartilham `system` e ferramentas byte a byte, com `cache_control`; escopo, tick e dados vão na mensagem do usuário. Cada instância paga cheia só a parte variável.
5. **Lote offline mais barato.** Os CSVs de previsão rodam em lote às 11h10 pela Message Batches API (50% do preço): contexto do veículo pré-calculado pelas ferramentas, saída estruturada, sem loop de ferramentas.
6. **Sobe no tick, desce no tick seguinte.** No tick: gatilhos → ônibus → linhas → rotas → regional; cada nível espera os filhos que acordaram. Diretiva que passou no verificador desce no tick seguinte, sem esperar ninguém.

**O modelo nunca é a fonte do número.** ETA, headway, fator de trecho e ganho de alocação saem das ferramentas. A saída de todo agente é JSON estrito (`output_config.format` com o schema do `Relatorio`). O verificador do nível reprova número, veículo, linha ou ponto que não veio de uma ferramenta chamada naquele turno; reprovou, uma nova tentativa; reprovou de novo, relatório de regra com `verificacao: "falhou"`.

**ETA dos CSVs (nota automática).** O agente Ônibus não escreve horário: escolhe uma correção entre as que a ferramenta `eta` oferece (fonte H1 a H4, espera de terminal, veículo parado, fator do veículo) e justifica. A correção só entra no CSV se a validação no histórico (4.1) mostrar ganho sobre o ETA de regra; senão o CSV é o de regra. Pedido em branco continua proibido.

**"Modelo diferente".** `eventos.csv`: `modelo_detector` = modelo do agente Linha (ou o nome da regra, quando ele não rodou). `decisoes.csv`: `modelo_triagem` = modelo do agente Regional. Nos padrões são modelos diferentes (Haiku e Opus); quem mudar `AGENTE_MODELO_*` mantém essa diferença.

**Superfície: Messages API com orquestrador próprio** em `engine/agentes/`, com `@anthropic-ai/sdk` (já instalado; única dependência do engine). Não usamos Claude Managed Agents: lá a delegação tem um nível só e no máximo 25 subagentes por sessão (docs conferidas em 28/11), e a árvore tem 4 níveis e centenas de escopos. Regras da API para os modelos acima: thinking adaptativo (nunca `budget_tokens` nem `disabled`), sem `tool_choice` forçado, `strict: true` nas ferramentas, `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) no Sonnet e no Opus, checar `stop_reason` antes de ler o conteúdo. Chave `ANTHROPIC_API_KEY` só no servidor.

**Log.** Cada chamada grava agente, tick, modelo, ferramentas chamadas com argumentos, latência, tokens e resultado do verificador. A UI mostra isso por relatório: é a prova do fluxo agêntico.

**Sem chave de API**, todos os níveis devolvem relatório de regra e a UI diz "agentes desligados: relatório de regra". Nunca texto fixo fingindo ser do modelo.

### Rotas do app

| Rota | Conteúdo |
| --- | --- |
| `/` | Escolha: "Sou operador" / "Sou passageiro" + relógio simulado |
| `/cco` e `/cco/[regiao]` | Mapa/lista de linhas por estado, alertas triados, avisos e diretivas emitidos pelos agentes, histórico de decisões com evidência |
| `/ponto` | Linha + ponto → próximos ônibus com ETA e faixa de incerteza |
| `/ir` | Origem + destino → até 3 opções com ETA e baldeação |
| `/api/estado?tick=&regiao=` | relatórios dos 4 níveis no tick |
| `/api/eta?tick=&stop_id=&servico=`, `/api/rota?tick=&de=&para=` | passageiro |
| `/api/triagem` (POST), `/api/decisoes` (GET, leitura do log) | regional |

Cache Components está ligado: dado dependente de `tick` é lido em componente cliente via fetch, ou em server component dentro de `<Suspense>`. Ler `node_modules/next/dist/docs/` antes de escrever route handler.

## 4. Algoritmos

Desde a mudança das 11h35, tudo nesta seção é **ferramenta** ou **gatilho** dos agentes da seção 3, e é também o relatório de regra usado quando o agente não acorda ou falha. Os limiares de "Escala quando" das fichas são os gatilhos que acordam o agente.

### 4.0 Limpeza (antes de tudo, `engine/core/limpeza.ts`)

Descartar: registro idêntico; segundo registro com mesmo `id_veiculo`+`datetime`; posição fora da caixa do município (lat −23,10 a −22,74; lon −43,80 a −43,09); `|datetime − minuto_utc| > 10 min` (relógio errado ou reenvio; vira anomalia do veículo, não entra em ETA). Ignorar o campo `velocidade` (unidade não documentada): velocidade sai de Δs/Δt. Veículo que troca de `servico`/`shape_id`: cada trecho contíguo é uma "corrida" separada.

### 4.1 Ônibus: projeção e ETA

**Projeção.** Shape em metros locais (equiretangular, lat0 = −22,9), distância acumulada `S`. Cada ponto do GTFS recebe `s_ponto` pela projeção no shape (igual a `CHEGADAS.md`). Registro projetado no segmento mais próximo dentro da janela `[s_ant − 400 m, s_ant + 1.500 m]` (evita pular para o outro lado em traçado que volta pela mesma rua); primeira projeção é global. `dist > 60 m` = fora do traçado. Recuo > 400 m = nova volta.

**Tempo histórico por trecho.** Das 222.870 chegadas observadas do histórico: para pontos consecutivos `k → k+1` do mesmo veículo e volta, `dt = chegada[k+1] − chegada[k]`, mantendo `5 s ≤ dt ≤ 900 s`.

- `H1[shape_id, k]` = mediana (com p25, p75, n), exige `n ≥ 5`
- `H2[stop_a, stop_b]` = mediana do par de pontos em qualquer linha (é o trecho do nível Rota), `n ≥ 5`
- `H3[servico]` = mediana da linha; `H4` = **78 s** (1,3 min/ponto)
- `T_hist(j)` = primeiro disponível na ordem H1, H2, H3, H4.

**Fator ao vivo.** Para o trecho `j` no tick `T`:

- `r_v` = (tempo que o veículo levou nos últimos até 5 trechos completos) / (soma de `T_hist` desses trechos), limitado a [0,6; 2,0]; sem trecho completo, `r_v = 1`.
- `r_j` = fator publicado pelo nível Rota para o par de pontos de `j`: mediana de `dt_obs / T_hist` dos veículos de qualquer linha que cruzaram o par nos últimos 15 min (mínimo 2 passagens), limitado a [0,6; 2,5]; sem dado, usa `r_v`.
- `f_j = 1 + w(h) · (0,5·r_v + 0,5·r_j − 1)`, com `w(h) = exp(−h / 10 min)` e `h` = tempo já acumulado até `j` (o trânsito de agora vale menos para daqui a 15 min).

**ETA.** Partindo do último registro válido (`t0`, `s0`), ponto alvo `m`:

`ETA_m = t0 + frac · T_hist(j0)·f_j0 + Σ_{j=j0+1}^{m−1} T_hist(j)·f_j`, com `frac = (s_ponto[j0+1] − s0) / (s_ponto[j0+1] − s_ponto[j0])`.

Ajustes: `ETA ≥ feita_em + 5 s`; se o veículo está parado (Δs < 30 m em ≥ 3 min) a menos de 300 m do início do shape, somar espera de terminal = mediana histórica do primeiro trecho (calibrar; senão 0). Faixa de incerteza para a UI: mesma soma com p25 e p75.

**Fallback em cascata (nunca deixar em branco):** sem shape válido ou sem projeção → descobrir o ponto do pedido na sequência do `servico` e usar `feita_em + 78 s × nº de pontos à frente`; se nem isso, `feita_em + 78 s × (posição do pedido na lista do veículo, 1 a 15)`.

**Validação.** (1) cinco exemplos com `avaliar_previsao.py`; (2) treinar H em 07/11 e 14/11, medir em 21/11 com pedidos próprios às 11h10. Meta do dia: > 55% dentro de 2 min no geral, reportar por faixa (0–5, 5–10, 10–20 min). Parâmetros a calibrar em grade pequena: pesos 0,5/0,5, τ = 10 min, janela de 15 min, limites do fator.

### 4.2 Linha e Ônibus: detectores (`engine/core/eventos.ts`)

Todo evento é candidato: `confianca` ∈ [0,1], `evidencia` com veículos, horários e números. Medição de headway no ponto de referência de cada `servico+shape` (ponto com mais passagens na janela) e, para saída, no 2º ponto do shape.

| Evento | Nível | Regra inicial | Confiança |
| --- | --- | --- | --- |
| `desvio` (fora do traçado) | Ônibus | ≥ 4 registros seguidos com `dist > 100 m` durante ≥ 2 min, veículo em movimento | 0,4 base; +0,2 se > 300 m; +0,3 se outro veículo da linha desvia no mesmo trecho (aí vira evento da Linha) |
| parado (anomalia; vira `atraso`) | Ônibus | Δs < 30 m por ≥ 5 min, a mais de 300 m dos extremos do shape, registros continuam chegando | 0,5; +0,2 se ≥ 10 min |
| relógio errado (anomalia, só relatório) | Ônibus | `|datetime − minuto_utc| > 10 min` | 0,95 |
| `atraso` | Linha | tempo observado nos últimos 10 trechos ≥ 1,5 × histórico **e** ≥ 5 min a mais, em ≥ 2 veículos da linha | 0,5 + 0,1 por veículo extra, teto 0,9 |
| `comboio` | Linha | 2 veículos do mesmo `servico+shape` com intervalo < 2 min no ponto (ou < 400 m no traçado) em 2 ticks seguidos, fora dos 300 m de terminal | 0,6; +0,2 se há buraco atrás |
| `buraco` | Linha | intervalo corrente > 2 × mediana observada na última hora **e** > 1,5 × headway planejado **e** ≥ 10 min | 0,5 + 0,1 × (razão − 2), teto 0,9 |
| `viagem_nao_saiu` | Linha | no 2º ponto, sem passagem há mais de 2 × headway planejado + 5 min, com `frequencies.txt` ativo no horário | teto **0,6**; −0,2 se há veículo do `servico` sem `shape_id` no período (ausência não é prova) |
| frota abaixo do plano (métrica, alimenta alocação) | Linha | `n_ativa / n_plan < 0,8` | n/a |

`n_ativa` = veículos distintos do `servico` com registro nos últimos 10 min (com ou sem shape). `n_plan = ceil(C / headway_secs)`, `C` = soma de `T_hist` de ida + volta × 1,10 (folga de terminal). Latência: detectores rodam a cada tick de 1 min, logo alerta em até 2 min; gravar `detectado_em` = tick.

### 4.3 Rota: trechos e A→B (`engine/core/rota.ts`)

**Trecho** = par ordenado de pontos consecutivos `(stop_a, stop_b)`, chave `segment_id = stop_a + ">" + stop_b`. Corredor = sequência de trechos usados por ≥ 3 linhas. Por tick publica `r_j` (4.1), nº de passagens e estado: `lento` se `r_j ≥ 1,5` com ≥ 3 passagens de ≥ 2 linhas.

**Grafo.** Nós = `stop_id`. Arestas de viagem `(a → b, servico, shape)` com custo `T_hist·f`; arestas a pé entre pontos a < 250 m (custo = distância / 1,2 m/s). Espera ao embarcar na linha ℓ no ponto p:

- primeiro embarque: ETA real do próximo veículo de ℓ que ainda não passou por p (do nível Ônibus); se não houver veículo rastreado, `h_obs(ℓ)/2`, e na falta, `h_plan(ℓ)/2`;
- baldeação: primeiro veículo de ℓ2 com ETA em p2 ≥ chegada + caminhada + 60 s; senão `h_obs(ℓ2)/2`.

**Busca.** Enumeração, não Dijkstra geral: (1) diretas: linhas com A e B no mesmo shape e `seq(A) < seq(B)`, aceitando pontos a até 250 m de A e de B; (2) 1 baldeação: para cada linha que passa em A e cada linha que chega em B, pontos de troca comuns ou a < 250 m. Ordenar por hora de chegada; devolver até 3 opções com `id_veiculo`, ETA de embarque, ETA de chegada e incerteza. Índices `stop → linhas` e `linha → pontos` no artefato do GTFS.

### 4.4 Regional: alocação de frota (`engine/core/alocacao.ts`)

**Não há dado de passageiros.** Proxy de demanda declarado na UI e no README: `w_ℓ = 3600 / headway_plan_ℓ` (ônibus/hora que a SMTR programou; a oferta planejada é a melhor leitura disponível da demanda esperada). Alternativa se sobrar tempo: multiplicar por nº de pontos da linha.

Espera média de quem chega ao acaso, com intervalos `h_i`: `W = Σh_i² / (2·Σh_i) = (h̄/2)·(1 + CV²)`. Com `n` veículos num ciclo `C`: `h̄ = C/n`.

Objetivo por região: minimizar `J = Σ_ℓ w_ℓ · (C_ℓ / (2·n_ℓ)) · (1 + CV_ℓ²)`.

Ações candidatas, todas viram diretiva **automática**, sem aprovação humana, dentro das restrições abaixo:

1. `segurar_no_ponto` (comboio): segurar o veículo de trás por `min(3 min, h̄/2 − intervalo atual)`. Ganho = redução de CV² recalculando os `h_i`. Não mexe em frota.
2. `injetar_veiculo` (realocar 1 veículo de `d` para `r`): ganho `Δ = w_r·C_r/2·(1/n_r − 1/(n_r+1)) − w_d·C_d/2·(1/(n_d−1) − 1/n_d) − w_r·t_desloc/60`.
3. `encurtar_viagem` (corte nº 2): só sugerida pelo LLM como texto, sem otimização.

Guloso: a cada rodada, o par `(d, r)` de maior `Δ > 0`; aplica nos contadores e repete. Como o custo é separável e convexo em `n`, o guloso é ótimo sem o termo de deslocamento. Restrições: doador com `n_d − 1 ≥ ceil(0,8·n_plan_d)` ou com comboio ativo; receptor com buraco ou `n_r < 0,8·n_plan_r`; terminais a ≤ 5 km (`t_desloc` = distância / 20 km/h ≤ 15 min); máximo 3 movimentos por região por tick; só propor se a espera da linha receptora cai ≥ 10%. Saída traz espera antes/depois por linha em minutos, rotulada estimativa.

**Regiões.** 5 áreas por caixa geográfica do centroide do shape (`engine/build/regioes.ts`): Centro, Zona Sul, Zona Norte, Barra/Jacarepaguá, Zona Oeste. Linha pertence à região do centroide. Demo focada em 1 região com ~30 linhas.

## 5. Contratos de dados

Relatório e diretiva: exatamente os de `TEMPLATE.md`. Só `metricas` muda por nível (ver fichas). Com os agentes LLM, o relatório ganha `autor`, `ferramentas` e `verificacao`, e entra um terceiro contrato, `Consulta` (pai pergunta ao filho, sem efeito). **Proposta:** entra em `engine/types.ts` com o acordo dos 4 donos. Artefatos em `artifacts/` (commitados):

```jsonc
// gtfs/shapes.json        { "<shape_id>": { "servico":"629", "direction_id":0, "destino":"...", "pts":[[lat,lon,s_m],...],
//                            "stops":[{"seq":1,"stop_id":"...","s":0.0}], "regiao":"zona-norte" } }
// gtfs/stops.json         { "<stop_id>": { "nome":"...", "lat":0, "lon":0, "shapes":["..."], "vizinhos":[["<stop_id>",180]] } }
// gtfs/linhas.json        { "<servico>": { "nome":"...", "shapes":["..."], "headway_plan_s":{"10":600,"11":600}, "ciclo_s":5400, "n_plan":9 } }
// trechos.json            { "h1":{"<shape_id>":[[mediana,p25,p75,n],...]}, "h2":{"a>b":[mediana,p25,p75,n]}, "h3":{"<servico>":78}, "h4":78 }
// replay/<regiao>.json    { "inicio":"2026-01-03T13:00:00Z", "veiculos":{ "<id_veiculo>": [[dt_s, rx_min, lat, lon, "<shape_id>|null", s_m|null, dist_m|null, "<servico>"], ...] } }
//                            dt_s = datetime − inicio; rx_min = minuto_utc − inicio (para a regra de disponibilidade)
```

Respostas das APIs (calculadas no tick):

```jsonc
// /api/estado  { "tick":"...", "calculado_em":"...", "regiao":"...", "relatorios":{ "regional":{...}, "rotas":[...], "linhas":[...], "onibus":[...] },
//                "eventos":[ {linha de eventos.csv} ], "propostas":[ {diretiva + "ganho_min":1.8, "espera_antes_min":9.2, "espera_depois_min":7.4} ] }
// /api/eta     { "tick":"...", "stop_id":"...", "chegadas":[ {"id_veiculo":"...","servico":"...","eta":"...","eta_p25":"...","eta_p75":"...","fonte":"h1|h2|h3|h4","pontos_a_frente":4} ] }
// /api/rota    { "tick":"...", "opcoes":[ {"chegada":"...","pernas":[ {"tipo":"onibus|a_pe","servico":"...","id_veiculo":"...","de":"...","para":"...","embarque":"...","desembarque":"..."} ]} ] }
// /api/triagem { "id_evento":"...", "modelo_triagem":"...", "confianca_triagem":0.8, "recomendacao":"avisar", "texto_sugerido":"...", "justificativa":"...",
//                "ferramentas":[{"nome":"consultar_linha","args":{}}], "verificacao":"ok|falhou" }
```

Log append-only (`decisoes`): uma entrada por triagem e por decisão do agente (aviso ou diretiva, emitida ou descartada), com `tick`, `autor` e os campos de `decisoes.csv`. `id_evento` estável: `ev-<tipo>-<servico>-<id_veiculo|stop_id>-<tick HHMM>`; mesmo evento em ticks seguidos mantém o primeiro id (deduplicar por tipo+servico+alvo em 10 min).

## 6. Divisão de trabalho e marcos

| Pessoa | Nível | Módulos |
| --- | --- | --- |
| P1 | Ônibus | `limpeza.ts`, `geo.ts`, `eta.ts`, `build/historico.ts`, `build/entrega.ts`, CSVs de previsão |
| P2 | Linha | `eventos.ts`, headway/frota, `eventos.csv`, conferência com os guias dos exemplos |
| P3 | Rota | `build/gtfs.ts`, `rota.ts`, fatores por trecho, telas `/ponto` e `/ir`, bônus GTFS-rt |
| P4 (líder) | Regional | `alocacao.ts`, `/api/triagem`, `/api/decisoes`, tela `/cco`, deploy, README, pitch |

| Hora | Marco (todos) |
| --- | --- |
| 11h45 | Repo público com 1º commit; `build/gtfs.ts` gera `shapes.json`/`stops.json`; leitura em stream do GPS funcionando; schemas desta spec congelados |
| 12h30 | P1: fallback 78 s/ponto gera os **dois CSVs completos** e commitados (piso de 46%). P4: deploy "hello" no Vercel com relógio simulado |
| 13h30 | P1: `trechos.json` + ETA H1/H2 medido nos 5 exemplos. P2: headway e comboio/buraco batendo com o guia da 629. P3: `replay/<regiao>.json` + `/api/eta`. Líder: `engine/agentes/` (runtime, roteamento pai e filho, verificador, log) com 1 agente de linha rodando ponta a ponta |
| 14h30 | `/api/estado` devolve relatórios dos 4 níveis; `/ponto` usável; agentes Linha e Regional rodando no tick da demo, Ônibus e Rota acordando por gatilho; custo e latência por tick medidos |
| 15h30 | Fluxo CCO completo no deploy: alerta → triagem → decisão do agente gravada. Alocação gulosa com proposta. `/ir` com opção direta |
| 16h15 | **Congela funcionalidade.** CSVs finais de previsão regenerados e medidos; `eventos.csv` gerado; `decisoes.csv` conforme a decisão em aberto nº 1 |
| 16h45 | README completo com exemplo de teste; teste do deploy em aba anônima por alguém de fora do nível; `pnpm check` e `pnpm build` |
| 17h10 | Envio do formulário (entrega progressiva: enviar também às 15h30 com o que houver) |
| 17h10–17h30 | Só correção de bug do deploy; roteiro do pitch de 6 min |

## 7. Riscos

| Risco | Mitigação |
| --- | --- |
| Pedido em branco conta como erro | CSV de fallback commitado às 12h30; `build/entrega.ts` falha se faltar chave ou sobrar duplicada |
| 1,8 M de registros em TS | Stream linha a linha, agrupar por veículo, guardar só os últimos 15 min por veículo para o ETA às 11h10 |
| Artefato de replay grande demais para o deploy | Só sábado A, só 1 região na demo, coordenadas com 5 casas, alvo < 5 MB por arquivo |
| Agente autônomo emite aviso ou diretiva errada | Verificador em código antes de valer; na dúvida o Regional não age (ficha, "Escala quando"); restrições da 4.4; no replay nada é despachado de verdade e o efeito aparece como estimativa; tudo no log |
| LLM lento ou fora do ar na demo | Timeout de 20 s; vale o relatório de regra (`regra-fallback-v1`), dito como tal, e nenhum aviso ou diretiva sai naquele tick (nunca texto fixo fingindo ser do modelo) |
| Projeção errada em shape que se cruza | Janela de busca por `s` anterior; teste com a 629 contra `chegadas-observadas.csv` |
| `viagem_nao_saiu` com falso positivo | Confiança com teto 0,6 e triagem obrigatória |
| Ganho de alocação contestado | Fórmula e proxy expostos na UI; rótulo "estimativa" |
| Custo e latência de LLM por tick | Só escopo com gatilho chama modelo; teto por nível e tick; pool de 16; orçamento de 45 s; Haiku nos níveis de volume; cache de prompt por nível; tokens e custo no log e na UI |
| Modelo inventa número ou veículo | Saída JSON estrita e verificador por nível; reprovou 2 vezes, relatório de regra com `verificacao: "falhou"` |
| CSV de previsão não reprodutível | O agente escolhe correção entre opções da ferramenta; a correção só entra se ganhar no histórico; o CSV de regra das 12h30 continua sendo o piso |
| Rate limit da API | Lote pela Message Batches API; ao vivo, retry com `retry-after` e queda para relatório de regra |

## 8. Cortes de escopo, em ordem

1. Bônus GTFS-realtime.
2. Ação `encurtar_viagem` e ajuste de rota na alocação.
3. Passageiro em linguagem natural.
4. Agente Ônibus por LLM (o nível volta ao relatório de regra; o CSV de previsão já tem o de regra como piso).
5. Baldeação no `/ir` (fica só linha direta).
6. Mapa (fica lista/tabela por linha).
7. Agente Rota por LLM (volta ao relatório de regra).
8. Mais de uma região na demo.
9. Fator ao vivo `r_j` de outros veículos (fica `r_v`).
10. Alocação entre linhas (fica só `segurar_no_ponto`).

Nunca cortar: os dois CSVs de previsão, deploy, relógio simulado visível, agentes LLM de Linha e Regional, cada decisão dos agentes gravada no log.

## 9. Exemplo de teste para o README (rascunho)

1. Abrir o deploy, clicar "Sou operador", região Zona Norte. O relógio simulado anda a partir de 10h20.
2. Abrir o primeiro alerta: ver evidência, triagem do modelo, ferramentas consultadas e o que o agente decidiu (avisar ou não, e com que texto). Conferir a linha em "Decisões".
3. Abrir uma realocação decidida pelo agente e ver a espera antes/depois (estimativa).
4. "Sou passageiro": linha 371, escolher um ponto, ver os próximos ônibus; em "Ir", escolher origem e destino.

## 10. Decisões em aberto (com recomendação)

| # | Decisão | Recomendação | Quem decide |
| --- | --- | --- | --- |
| 1 | `decisoes.csv` num sistema sem etapa humana. O Nível 3 do enunciado pede um operador que aceita, rejeita ou ajusta, com meta de 85% de concordância; o arquivo não é obrigatório, "mas pesa", e os jurados conferem que uma pessoa decidiu. A rubrica de Fluxo Agêntico também cita revisão humana | (a) Não entregar o arquivo e dizer no README que o sistema é autônomo por desenho; ou (b) uma pessoa do time audita ≥ 20 decisões **depois** de tomadas, só para medir a concordância, sem travar nada. Recomendado: (b), que mantém a autonomia sem abrir mão do Nível 3. Nunca preencher decisão humana que não aconteceu | time |
| 2 | Modelo de cada nível | Ônibus e Linha `claude-haiku-5-5` (volume), Rota `claude-sonnet-5-5`, Regional `claude-opus-5-5` (triagem e diretivas); configurável por `AGENTE_MODELO_<NIVEL>`. Linha e Regional precisam ficar em modelos diferentes ("modelo diferente") | líder |
| 3 | Região e dia da demo | Zona Norte, sábado A, 10h00 às 11h10 | líder |
| 4 | Proxy de demanda | `3600 / headway planejado`, declarado na tela; multiplicar por nº de pontos só se sobrar tempo | Regional |
| 5 | Definição de corredor | Trechos contíguos com ≥ 3 linhas; se fragmentar demais, fixar à mão 3 ou 4 corredores da região da demo | Rota |
| 6 | Limiares numéricos (pesos do fator ao vivo, τ, janelas, limites) | São ponto de partida. Cada dono calibra no histórico (treino em 2 sábados, teste no 3º) e registra o valor final na ficha | cada dono |
| 7 | Nomes dos donos | Trocar P1..P4 nas fichas | líder |
| 8 | Repositório público | `git` não está instalado na máquina do líder; instalar e criar o repo antes de 12h (regra 1: 1º commit depois das 10h) | líder |
| 9 | Superfície dos agentes | Messages API com orquestrador próprio em `engine/agentes/`; Managed Agents só delega um nível e tem 25 subagentes por sessão | líder |
| 10 | Tetos por tick | 40 ônibus, 20 linhas, 8 corredores, 1 regional por região; pool 16; 45 s. Calibrar com custo e latência medidos às 14h30 | líder |

## 11. Modos de transporte: escopo de hoje e expansões futuras

Hoje o nível de veículo tem dois agentes em escopo: o **Ônibus**, para o ônibus comum, e o **Metrô**. Frescão, BRT e VLT são **expansões futuras**: não entram na entrega de 28/11. Conferido em 28/11 no GTFS oficial (`referencias/gtfs_schedule.zip`) e em `DADOS.md` do repositório do evento.

| Modo | No GTFS (plano) | No GPS do dataset | O que falta para virar agente próprio |
| --- | --- | --- | --- |
| Ônibus comum | 432 linhas (`route_type` 700) | Sim (`modo = onibus`) | Em escopo hoje: agente Ônibus |
| **Metrô** | **Não** está no GTFS | **Não** | Em escopo hoje: agente Metrô. O material do evento não tem trens (não é dado da SMTR); só há 60 pontos de ônibus de integração com "Metrô" no nome, de 7.694. Fonte: dado público se houver, senão simulado (abaixo) |
| **Ônibus executivo / frescão** | 27 linhas (`route_type` 200) | Provavelmente sim, como `modo = onibus` (não conferido) | Separar pelo `route_type` do traçado e calibrar à parte (menos paradas, tarifa e trajeto próprios). Até lá, se aparecer no GPS com traçado, é tratado como ônibus comum |
| **BRT (MOBI-Rio)** | 30 linhas (`route_type` 702, agência 20001) | **Não**: só na API ao vivo | Ingerir a API ao vivo, histórico próprio de tempos por trecho e regras de estação e pista exclusiva |
| **VLT** | **Não** está no GTFS | Sim (`modo = vlt`), mas **sem `shape_id`** | Montar o trajeto do trilho e as paradas, ligar posição por proximidade e definir regras próprias (não desvia de rota; para em cruzamentos) |

**Metrô: fonte de dados em duas etapas (decisão de 28/11).**

1. **Buscar dado público.** Buscas de 12h10 e 12h30: não achamos GTFS nem posição de trens publicados pela MetrôRio. No DATA.RIO oficial (portal ArcGIS da Prefeitura) achamos **estações (41) e traçados (linhas 1, 2 e 4)**, CC BY 4.0, e planilhas de passageiros por estação (dado da MetrôRio, licença a conferir). Baixados em `data/metro/` (fontes em `data/metro/FONTES.md`; a pasta está no `.gitignore`). O mapa já tem um traçado próprio vindo do OpenStreetMap (`lib/traffic/metro-lines.json`, Lucas).
2. **Se não houver dado de operação, usar dado simulado, o mais próximo da realidade.** Estações e linhas reais (DATA.RIO), e trens, horários e intervalos **gerados** a partir de parâmetros públicos citados no README (horário de operação, intervalo típico por linha e faixa horária).

Regras para o dado simulado:

- **Sempre rotulado.** Na UI, em todo relatório (`fonte: "simulado"`) e no README ("O que é real e o que é simulado"). Nunca apresentado como ao vivo nem como dado da MetrôRio (regra 6 desclassifica resultado fixo apresentado como real).
- **Reprodutível.** Gerador em código, com semente fixa e parâmetros num arquivo versionado; o mesmo replay dá o mesmo resultado.
- **Sem nota de precisão.** Não há gabarito de chegada de trem: nenhum número de acerto do agente Metrô é afirmado.
- **Mesmo contrato.** O agente Metrô segue `TEMPLATE.md`; anomalias simuladas (trem parado, intervalo aberto) são injetadas pelo gerador e declaradas como tal.
- Fonte externa usada entra no README em "O que veio pronto".

O mapa já simula trens (`lib/traffic/metro.ts`, Lucas) a partir de horário e intervalos publicados, com fontes citadas no código, e de propósito **não** os entrega às ferramentas dos agentes. Reaproveitar esses parâmetros nos agentes exige combinar com ele.

### Hierarquia por modo (decisões de 28/11)

```
                    Regional
                       ▲
                     Rota   ← recebe as duas Linhas
                 ▲          ▲
        Linha Ônibus      Linha Metrô
             ▲                 ▲
      Agente Ônibus       Agente Metrô
```

- Um agente por modo, com o **mesmo contrato** de relatório, consulta e evidência (`TEMPLATE.md`). Muda por modo: ferramentas, **lista de diagnósticos travada pelo schema em código**, gatilhos e limiares.
- Linha Ônibus e Linha Metrô são agentes separados; cada uma só consulta veículos do próprio modo. As duas respondem à **Rota**, que é onde os modos se encontram.
- **Uso do metrô na demo: passageiro planejando viagem de A a B** (`/ir`). A Rota monta opções com ônibus e metrô (no máximo 1 baldeação, caminhada até 250 m entre ponto e estação), consulta a Linha Metrô antes de recomendar um trecho de metrô e rotula esse trecho como **simulado**. O uso pelo operador (reforço de ônibus quando o metrô para) ficou fora.
- Fichas: `onibus.md`, `metro.md`, `linha-metro.md`. Mudanças na Rota dependem do dono dela e estão em `docs/agents/status-onibus-metro.md`.
- Mudar a hierarquia para aceitar filhos de modos diferentes exige acordo do time, e mudar `engine/types.ts`, dos 4 donos.

### Dados por aba do dashboard (decisão de 28/11)

| Aba | Dados | Mostra |
| --- | --- | --- |
| **Prefeitura** | Replay real dos sábados do evento, com relógio simulado e análise no tempo | Agentes com ferramentas reais (Ônibus: `ver_trilha`, `testar_outros_tracados`, `comparar_com_tipico`); ocorrências e lotação simuladas, rotuladas |
| **Civil** | **Tudo simulado, calibrado pelos dados reais** | Viagem de A a B com ônibus e metrô, previsão de chegada, lotação, ocorrências |

Hoje a aba Prefeitura da `dev` mostra o mapa ao vivo; passar para o replay depende do Lucas. A aba Civil diz em tela que os dados são simulados.

Base de cada dado simulado: ônibus nos traçados e pontos reais do GTFS, com tempo por trecho pela mediana dos 3 sábados e variação pela faixa p25 a p75; metrô pelo gerador do mapa (`lib/traffic/metro.ts`); lotação pelos indicadores de passageiros por viagem (ônibus) e fluxo por linha (metrô) do DATA.RIO; ocorrências e chuva pelo perfil médio de sábado do COR e do Alerta Rio.

### Regra das datas do caso (não descobrir a data real)

Os sábados do caso são reais com data trocada; buscar a data real desclassifica. Para não quebrar a regra:

1. Calibrar só com **agregados** (média por tipo, hora e sábado típico de um período longo). O projeto guarda um arquivo de parâmetros, nunca registros com data.
2. Nunca cruzar dado real do dia a dia (ocorrências, chuva, trânsito) com o GPS do caso para "ver se bate".
3. Eventos simulados são sorteados com o perfil calibrado e semente fixa; nenhum é registro real com data trocada.
4. A API ao vivo serve só para a demo do momento, nunca para baixar a janela dos sábados do caso.
5. Script de calibração separado do gerador, fonte citada em cada parâmetro, e uma frase no README: as datas reais não foram buscadas; ocorrências e chuva são simuladas a partir de médias públicas.

Liberado: o histórico de 07, 14 e 21/11 fornecido pelo evento e dados públicos que não dependem da data do caso (estações, traçados, médias anuais).
