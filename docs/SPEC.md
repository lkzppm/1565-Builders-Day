# SPEC: Monitor Inteligente da Mobilidade (Trilha Prefeitura do Rio / SMTR)

Prazo: **17h30 de 28/11**. Time de até 4 pessoas, cada uma dona de um nível. Fichas dos agentes: `docs/agents/{onibus,linha,rota,regional}.md` (contrato em `docs/agents/TEMPLATE.md`).

## 0. Estado atual e estrutura real (atualizado 11h20)

Onde os nomes de arquivo das seções 3 a 6 divergirem desta seção, **vale esta**. Os algoritmos, limiares e contratos das seções 4 e 5 continuam valendo.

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
| `app/` | UI Next.js do starter. Importa os módulos de `engine/<nivel>/` nos route handlers | A fazer depois dos engines |

Preparar a máquina (cada pessoa): Node 26+, `xz`, baixar a pasta `mobilidade` do repositório do evento para `data/mobilidade/`, descompactar `referencias/gtfs_schedule.zip` em `data/mobilidade/referencias/gtfs/`, rodar `node engine/build-cache.ts all`.

## 1. Usuário, dor e rubrica

| Usuário | Dor hoje | O que entregamos |
| --- | --- | --- |
| **Operador do CCO da SMTR** | Atraso, comboio, buraco e desvio só são apurados horas depois; não há cruzamento GTFS x GPS em tempo real; não há sugestão de ação | Painel por região: alertas triados com evidência, proposta de realocação com ganho estimado, botão aceitar / rejeitar / ajustar, tudo registrado |
| **Passageiro** | No ponto, não sabe quando o próximo ônibus chega; apps mostram a tabela | Tela "ponto + linha" com ETA real, e "de A a B": qual linha/veículo pegar, com ETA e 1 baldeação |

| Critério (peso) | Como pontuamos |
| --- | --- |
| Impacto Real (30) | Nota de previsão medida (% dentro de 2 min) acima de 46% nos dois casos; alerta em até 2 min; fluxo do operador utilizável como está |
| Fluxo Agêntico (20) | 4 níveis que sobem relatório e descem diretiva; triagem por LLM com ferramentas (decide o que consultar), verificador em código, humano aprova; log append-only rastreável |
| Produto (15) | Dois fluxos testáveis sem ajuda (seção 9), horário simulado sempre visível |
| Engenharia (15) | Mesmo engine no build e no deploy, regra de disponibilidade aplicada, testes nos 5 exemplos, dado sujo tratado (seção 4.0) |
| Ideia (10) / Apresentação (10) | Hierarquia ônibus→linha→rota→regional; fecha o ciclo detectar → decidir → alocar; honestidade sobre o que é estimativa |

## 2. Entregáveis

| Item | Arquivo / local | Obrigatório | Dono |
| --- | --- | --- | --- |
| Previsões caso principal (42.480 pedidos, **nenhum em branco**) | `entregas/previsoes-caso-principal.csv` | Sim | Ônibus |
| Previsões caso adicional (226 pedidos, linha 371) | `entregas/previsoes-caso-adicional.csv` | Sim | Ônibus |
| Eventos | `entregas/eventos.csv` | Pesa | Linha |
| Decisões de triagem | `entregas/decisoes.csv` | Pesa | Regional |
| Deploy público (Vercel) | link no README | Sim, sem ele desclassifica | Regional/UI |
| README do time (campos do README geral + exemplo de teste) | `README.md` | Sim | líder |
| Bônus GTFS-realtime | `/api/gtfs-rt/{trip-updates,vehicle-positions,alerts}` | Não (corte nº 1) | Rota |

Formatos (copiados de `referencias/modelo-*.csv`; UTC ISO com `Z`; identificadores sempre texto):

- Previsões: `feita_em,id_veiculo,stop_id,chegada_prevista`. Copiar as 3 chaves do arquivo de pedidos.
- Eventos: `id_evento,detectado_em,tipo,servico,id_veiculo,stop_id,descricao,evidencia,confianca,modelo_detector`. `tipo` ∈ atraso, viagem_nao_saiu, desvio, comboio, buraco. `modelo_detector` = nome da regra, ex.: `regra-intervalo-v1`.
- Decisões: `id_evento,avaliado_em,modelo_triagem,confianca_triagem,recomendacao,texto_sugerido,justificativa,decisao_humana,operador,decidido_em,texto_final`. `recomendacao` ∈ avisar, nao_avisar. `decisao_humana` ∈ aceitou, rejeitou, ajustou.

## 3. Arquitetura

Stack: **engine em TypeScript sem dependências** (`engine/`, Node 26 executa `.ts` nativo) + app Next.js 16 do starter. O mesmo código do engine roda (a) em lote na máquina local, para gerar artefatos e CSVs, e (b) dentro dos route handlers no deploy. Python só para medir (`scripts/avaliar_previsao.py` do dataset).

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
| Triagem LLM | **Chamada real** à API a cada evento novo | mostra modelo, latência e ferramentas chamadas |
| Decisão humana | **Real**, feita pelo jurado/operador | gravada com `operador` e `decidido_em` |
| Efeito de uma realocação | **Estimativa** (o replay não muda o passado) | rotulado "ganho estimado", nunca como resultado |

Regra de disponibilidade em todo cálculo no tick `T`: só registros com `datetime < T` **e** `minuto_utc` de minuto anterior a `T`. Uma única função `disponiveis(replay, T)` em `engine/core/tempo.ts`; ninguém filtra por conta própria.

### Onde entra LLM

| Ponto | LLM? | Detalhe |
| --- | --- | --- |
| Projeção, ETA, headway, detectores, grafo, otimização | Não | Código determinístico com testes |
| Triagem de evento (Regional) | **Sim** | Claude via API em `app/api/triagem/route.ts`, com tool use: o modelo escolhe quais ferramentas chamar (`consultar_linha`, `consultar_veiculo`, `consultar_trecho`, `eventos_relacionados`, `simular_realocacao`), devolve `confianca`, `recomendacao`, `texto_sugerido`, `justificativa` |
| Verificação da triagem | Não | Código: texto ≤ 200 caracteres, cita só linha/ponto que existem no evento, números batem com a evidência; se falhar, volta ao modelo 1 vez, depois marca `verificacao: falhou` e exige humano |
| Explicar proposta de realocação ao operador | Sim (mesma rota) | Texto a partir dos números do guloso; os números nunca vêm do modelo |
| Passageiro em linguagem natural ("como chego na Saens Peña?") | Sim, opcional (corte nº 3) | Modelo resolve os pontos e chama `rota_ab` |

"Modelo diferente": detector = regras (`regra-*-v1`), triagem = LLM. Gravar os dois nomes em cada linha. Chave `ANTHROPIC_API_KEY` só no servidor; ID do modelo em `lib/llm.ts` (conferir pela skill `claude-api`). Limite: 1 triagem por evento, cache por `id_evento`, máximo 6 chamadas de ferramenta.

### Rotas do app

| Rota | Conteúdo |
| --- | --- |
| `/` | Escolha: "Sou operador" / "Sou passageiro" + relógio simulado |
| `/cco` e `/cco/[regiao]` | Mapa/lista de linhas por estado, fila de alertas triados, propostas de alocação, histórico de decisões, exportar `decisoes.csv` |
| `/ponto` | Linha + ponto → próximos ônibus com ETA e faixa de incerteza |
| `/ir` | Origem + destino → até 3 opções com ETA e baldeação |
| `/api/estado?tick=&regiao=` | relatórios dos 4 níveis no tick |
| `/api/eta?tick=&stop_id=&servico=`, `/api/rota?tick=&de=&para=` | passageiro |
| `/api/triagem` (POST), `/api/decisoes` (GET/POST) | regional |

Cache Components está ligado: dado dependente de `tick` é lido em componente cliente via fetch, ou em server component dentro de `<Suspense>`. Ler `node_modules/next/dist/docs/` antes de escrever route handler.

## 4. Algoritmos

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

Ações candidatas, todas viram diretiva que **exige aprovação humana**:

1. `segurar_no_ponto` (comboio): segurar o veículo de trás por `min(3 min, h̄/2 − intervalo atual)`. Ganho = redução de CV² recalculando os `h_i`. Não mexe em frota.
2. `injetar_veiculo` (realocar 1 veículo de `d` para `r`): ganho `Δ = w_r·C_r/2·(1/n_r − 1/(n_r+1)) − w_d·C_d/2·(1/(n_d−1) − 1/n_d) − w_r·t_desloc/60`.
3. `encurtar_viagem` (corte nº 2): só sugerida pelo LLM como texto, sem otimização.

Guloso: a cada rodada, o par `(d, r)` de maior `Δ > 0`; aplica nos contadores e repete. Como o custo é separável e convexo em `n`, o guloso é ótimo sem o termo de deslocamento. Restrições: doador com `n_d − 1 ≥ ceil(0,8·n_plan_d)` ou com comboio ativo; receptor com buraco ou `n_r < 0,8·n_plan_r`; terminais a ≤ 5 km (`t_desloc` = distância / 20 km/h ≤ 15 min); máximo 3 movimentos por região por tick; só propor se a espera da linha receptora cai ≥ 10%. Saída traz espera antes/depois por linha em minutos, rotulada estimativa.

**Regiões.** 5 áreas por caixa geográfica do centroide do shape (`engine/build/regioes.ts`): Centro, Zona Sul, Zona Norte, Barra/Jacarepaguá, Zona Oeste. Linha pertence à região do centroide. Demo focada em 1 região com ~30 linhas.

## 5. Contratos de dados

Relatório e diretiva: exatamente os de `TEMPLATE.md`. Só `metricas` muda por nível (ver fichas). Artefatos em `artifacts/` (commitados):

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

Log append-only (`decisoes`): uma entrada por triagem e por decisão humana, com `tick`, `autor` e os campos de `decisoes.csv`. `id_evento` estável: `ev-<tipo>-<servico>-<id_veiculo|stop_id>-<tick HHMM>`; mesmo evento em ticks seguidos mantém o primeiro id (deduplicar por tipo+servico+alvo em 10 min).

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
| 13h30 | P1: `trechos.json` + ETA H1/H2 medido nos 5 exemplos. P2: headway e comboio/buraco batendo com o guia da 629. P3: `replay/<regiao>.json` + `/api/eta` |
| 14h30 | `/api/estado` devolve relatórios dos 4 níveis; `/ponto` usável; triagem LLM respondendo para 1 evento |
| 15h30 | Fluxo CCO completo no deploy: alerta → triagem → decisão gravada. Alocação gulosa com proposta. `/ir` com opção direta |
| 16h15 | **Congela funcionalidade.** CSVs finais de previsão regenerados e medidos; `eventos.csv` gerado; uma pessoa do time opera a triagem de ≥ 20 eventos para `decisoes.csv` |
| 16h45 | README completo com exemplo de teste; teste do deploy em aba anônima por alguém de fora do nível; `pnpm check` e `pnpm build` |
| 17h10 | Envio do formulário (entrega progressiva: enviar também às 15h30 com o que houver) |
| 17h10–17h30 | Só correção de bug do deploy; roteiro do pitch de 6 min |

## 7. Riscos

| Risco | Mitigação |
| --- | --- |
| Pedido em branco conta como erro | CSV de fallback commitado às 12h30; `build/entrega.ts` falha se faltar chave ou sobrar duplicada |
| 1,8 M de registros em TS | Stream linha a linha, agrupar por veículo, guardar só os últimos 15 min por veículo para o ETA às 11h10 |
| Artefato de replay grande demais para o deploy | Só sábado A, só 1 região na demo, coordenadas com 5 casas, alvo < 5 MB por arquivo |
| Sem disco gravável no Vercel para decisões | Ver decisão em aberto nº 1; mínimo: `localStorage` + exportar CSV + `decisoes.csv` commitado |
| LLM lento ou fora do ar na demo | Timeout de 20 s, resposta marcada "triagem indisponível, decida manualmente" (nunca texto fixo fingindo ser do modelo) |
| Projeção errada em shape que se cruza | Janela de busca por `s` anterior; teste com a 629 contra `chegadas-observadas.csv` |
| `viagem_nao_saiu` com falso positivo | Confiança com teto 0,6 e triagem obrigatória |
| Ganho de alocação contestado | Fórmula e proxy expostos na UI; rótulo "estimativa" |

## 8. Cortes de escopo, em ordem

1. Bônus GTFS-realtime.
2. Ação `encurtar_viagem` e ajuste de rota na alocação.
3. Passageiro em linguagem natural.
4. Baldeação no `/ir` (fica só linha direta).
5. Mapa (fica lista/tabela por linha).
6. Mais de uma região na demo.
7. Fator ao vivo `r_j` de outros veículos (fica `r_v`).
8. Alocação entre linhas (fica só `segurar_no_ponto`).

Nunca cortar: os dois CSVs de previsão, deploy, relógio simulado visível, triagem LLM com decisão humana gravada.

## 9. Exemplo de teste para o README (rascunho)

1. Abrir o deploy, clicar "Sou operador", região Zona Norte. O relógio simulado anda a partir de 10h20.
2. Abrir o primeiro alerta: ver evidência, triagem do modelo e ferramentas consultadas. Clicar aceitar, rejeitar ou ajustar o texto. Conferir a linha em "Decisões" e baixar `decisoes.csv`.
3. Abrir uma proposta de realocação, ver espera antes/depois e aprovar.
4. "Sou passageiro": linha 371, escolher um ponto, ver os próximos ônibus; em "Ir", escolher origem e destino.

## 10. Decisões em aberto (com recomendação)

| # | Decisão | Recomendação | Quem decide |
| --- | --- | --- | --- |
| 1 | Onde gravar decisões humanas no deploy (Vercel não tem disco gravável) | Vercel Blob ou KV se der em 20 min; senão `localStorage` + exportar CSV, e `entregas/decisoes.csv` commitado com as decisões que uma pessoa do time tomou | Regional |
| 2 | Modelo da triagem | `claude-haiku-5-5` (rápido e barato; o detector é por regras, então atende ao "modelo diferente"), configurável por `TRIAGE_MODEL` | Regional |
| 3 | Região e dia da demo | Zona Norte, sábado A, 10h00 às 11h10 | líder |
| 4 | Proxy de demanda | `3600 / headway planejado`, declarado na tela; multiplicar por nº de pontos só se sobrar tempo | Regional |
| 5 | Definição de corredor | Trechos contíguos com ≥ 3 linhas; se fragmentar demais, fixar à mão 3 ou 4 corredores da região da demo | Rota |
| 6 | Limiares numéricos (pesos do fator ao vivo, τ, janelas, limites) | São ponto de partida. Cada dono calibra no histórico (treino em 2 sábados, teste no 3º) e registra o valor final na ficha | cada dono |
| 7 | Nomes dos donos | Trocar P1..P4 nas fichas | líder |
| 8 | Repositório público | `git` não está instalado na máquina do líder; instalar e criar o repo antes de 12h (regra 1: 1º commit depois das 10h) | líder |
