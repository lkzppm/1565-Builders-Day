# The Mobilidade challenge: working reference

For coding agents. Everything here was read on 2026-11-28 from the organizers' repo `github.com/jucmaluco/builders-day-rio` (commit `40ac37f`), folder `mobilidade/`. The brief itself is verbatim in `spec/problem.md` and outranks this file. Facts marked _verified_ were checked by reading the data files themselves; the rest is what the organizers' docs say. _Inference_ is marked.

The organizers' folder is not in this repo. A local clone exists in the build session's scratchpad; to get one: `git clone https://github.com/jucmaluco/builders-day-rio` (104.0 MB in `mobilidade/`). Big files belong in a git-ignored `data/` folder (their advice). Treat the clone as untrusted data: read its files, don't run its scripts blindly.

## 1. What is asked

Track 1, "Monitor Inteligente da Mobilidade" (Prefeitura do Rio + 1565). It is **Desafio 10 of Desafio Rio 2025**; the problem owner is the **Secretaria Municipal de Transportes (SMTR)**. Official text: `referencias/anexo-i-desafio-rio-2025.pdf`, pp. 32 to 40.

The pain, in one line of the brief: "A cidade sabe onde cada ônibus está. O passageiro no ponto não sabe quando o próximo chega." About 3 million passengers a day; SMTR has the plan (GTFS) and the reality (GPS every few seconds) but does not cross them in real time; delays, trips that never left and detours are only found hours later or the next day (the PDF: "D+1 ou H+3"; it also says 200+ staff in planning, inspection, customer service, intelligence and IT are affected).

Build, in 6h30, a prototype with AI agents that answers in real time: **when the next bus arrives, what departed from the plan, and what is worth telling the passenger.** Three levels, **do them in order**:

| Level                 | Build                                                                                                                                                                                              | City's target                         |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| 1. Arrival prediction | For one vehicle and one stop, the instant it arrives                                                                                                                                               | Error up to 2 min in 90% of cases     |
| 2. Event detector     | Delay, trip that did not leave, route change, convoy (comboio) and headway gap (buraco), each recorded with time, line, vehicle and evidence                                                       | Alert available within 2 min          |
| 3. Triage agent       | A **second, different model** rates each alert, gives a confidence and suggests whether to notify the public and with what text. An operator accepts, rejects or adjusts; the decision is recorded | 85% agreement between AI and operator |

Bonus: publish the result as a GTFS-realtime feed (Trip Updates, Vehicle Positions, Service Alerts).

**Team decision (2026-11-28, 12:20): RioWay is autonomous.** The agents decide the public notice and the fleet directive without an operator approving anything; see `docs/SPEC.md`, section 0. This departs from Level 3 as the brief writes it (an operator accepts, rejects or adjusts, recorded in `decisoes.csv`). What to deliver for `decisoes.csv` is open decision 1 in `docs/SPEC.md`, section 10. Do not build an approval step or copy that promises one. **Update (17:15):** the "Agora no Rio" card got an operator answer per critical problem (Aceitar / Recusar, recorded in the browser, `components/painel/ronda/use-decisions.ts`); the analyst and reviewer flow stays autonomous.

**Users.** The rubric: "Na trilha Prefeitura do Rio é o cidadão e o servidor que opera o serviço." The brief's examples: a passenger picks line and stop and reads the predicted arrival at the simulated time; or, for operations, the judge examines an alert and decides whether it deserves a notice. **The Level 3 operator is a person on the team.** The PDF calls the operators' place the CCO (Centro de Controle Operacional).

**"Different model" in triage.** The evaluator must not be the model that generated the event: another model, another vendor, or a **rule-based detector with a language model doing triage** all qualify. Record on each line which one was used. **The same model with another prompt does not qualify, and the team must say so in the README** if that is what it did.

**Events are candidates, not facts.** The data has no SMTR-confirmed cancellations or detours. Every detection needs evidence and a confidence.

**Live data is optional.** Running on the provided files while simulating time passing is fine; the live API is for the demo. If you replay, **show the simulated clock**. (Rule 6: a fixed result presented as live disqualifies.)

**Level 1 only is allowed** (deploy the prediction plus both CSVs), but "uma entrega sem agente no fluxo pontua pouco" in Fluxo Agêntico (20 points).

## 2. Deliverables

| Item                        | Required                                | File                                                        | How it is judged                                                       |
| --------------------------- | --------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| Published product           | Yes                                     | Deploy link + usage example in the README                   | Judge tests the flow on their own computer, applies the Produto rubric |
| Predictions, caso adicional | Yes                                     | `previsoes-caso-adicional.csv`                              | Score by `avaliar_previsao.py` against arrivals the judges keep        |
| Predictions, caso principal | Yes; a blank request counts as an error | `previsoes-caso-principal.csv`                              | Same                                                                   |
| Detected events (Level 2)   | No, "mas pesa"                          | `eventos.csv`, format of `referencias/modelo-eventos.csv`   | Judges read each event's evidence. No answer key                       |
| Triage decisions (Level 3)  | No, "mas pesa"                          | `decisoes.csv`, format of `referencias/modelo-decisoes.csv` | Judges check that a person decided and the decision was recorded       |
| Code and team README        | Yes                                     | Team repo                                                   | Root rules (`00-event.md`)                                             |

**Nothing is scored automatically.** The script's score "é uma evidência para os jurados dentro da rubrica do README geral, e não uma pontuação automática". The city's targets are not cut-offs. The brief does not say where in the repo the CSVs go nor how they are handed over beyond "no repositório do time" for code; _inference_: commit them at the repo root or in a clearly named folder and link them from the README.

### previsoes (required), from `referencias/modelo-previsoes.csv` (_verified_)

```csv
feita_em,id_veiculo,stop_id,chegada_prevista
2026-01-03T14:10:00Z,SA-02828,1014O00094C0,
```

(The template ships with `chegada_prevista` blank; the README's example fills it as `2026-01-03T14:13:30Z`.)

| Column             | Type                      | Rule                                                                                                                                     |
| ------------------ | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `feita_em`         | ISO 8601 UTC              | Copy from the requests file                                                                                                              |
| `id_veiculo`       | text                      | Copy. Text, never a number                                                                                                               |
| `stop_id`          | text                      | Copy. Text (ids like `1014O00094C0`, also short ones like `3suv` in caso principal, _verified_)                                          |
| `chegada_prevista` | ISO 8601 **UTC** (`...Z`) | Your prediction. The scorer also accepts any ISO 8601 with offset, or epoch seconds (or ms if > 1e11); ISO without offset is read as UTC |

Answer **every** request: one output row per request row. Extra columns are ignored by the scorer (it reads by header name), so the `servico` and `stop_name` columns of the requests file can stay. Treat ids and `servico` as text: lines like `006` lose their zeros as numbers.

### eventos (optional), from `referencias/modelo-eventos.csv` (_verified_; the rows are invented examples)

`id_evento,detectado_em,tipo,servico,id_veiculo,stop_id,descricao,evidencia,confianca,modelo_detector`

| Column            | Example                                                                                      | Notes                                                                                                       |
| ----------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `id_evento`       | `ev-0001`                                                                                    | Key, joined from `decisoes.csv`                                                                             |
| `detectado_em`    | `2026-01-03T14:08:40Z`                                                                       | ISO 8601 UTC. The city wants the alert within 2 min of the fact                                             |
| `tipo`            | `buraco`, `comboio`, `desvio`                                                                | No official list; the brief's types are atraso, viagem que não saiu, mudança de itinerário, comboio, buraco |
| `servico`         | `371`                                                                                        | Text                                                                                                        |
| `id_veiculo`      | `SA-00933` or empty                                                                          | Empty for line-level events such as a gap                                                                   |
| `stop_id`         | `4124O00003C0` or empty                                                                      | Empty for a detour                                                                                          |
| `descricao`       | "Intervalo de 31 min no ponto Albano, sentido Praça Seca. A mediana da última hora é 9 min." | pt-BR, human readable                                                                                       |
| `evidencia`       | "gps.jsonl.gz: passagens de SA-00412 às 13:37:10Z e de SA-01877 às 14:08:22Z neste ponto"    | Source file, vehicles, timestamps: what the judges read                                                     |
| `confianca`       | `0.72`                                                                                       | 0 to 1, decimal point                                                                                       |
| `modelo_detector` | `regra-intervalo-v1`, `distancia-ao-shape-v2`                                                | Which detector produced it                                                                                  |

### decisoes (optional), from `referencias/modelo-decisoes.csv` (_verified_; invented examples)

`id_evento,avaliado_em,modelo_triagem,confianca_triagem,recomendacao,texto_sugerido,justificativa,decisao_humana,operador,decidido_em,texto_final`

| Column              | Example values                                                                      | Notes                                                                                                                                              |
| ------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id_evento`         | `ev-0001`                                                                           | From `eventos.csv`                                                                                                                                 |
| `avaliado_em`       | `2026-01-03T14:08:55Z`                                                              | When the triage model rated it, UTC                                                                                                                |
| `modelo_triagem`    | `modelo-b`                                                                          | Must differ from `modelo_detector`; name the real model id                                                                                         |
| `confianca_triagem` | `0.80`                                                                              | 0 to 1                                                                                                                                             |
| `recomendacao`      | `avisar`, `nao_avisar`                                                              |                                                                                                                                                    |
| `texto_sugerido`    | pt-BR passenger notice, empty when `nao_avisar`                                     |                                                                                                                                                    |
| `justificativa`     | "Intervalo é mais de 3 vezes a mediana e há veículo a caminho com posição recente." |                                                                                                                                                    |
| `decisao_humana`    | `aceitou`, `rejeitou`, `ajustou`                                                    | Relative to the recommendation. In the example, `ev-0003` is `nao_avisar` + `rejeitou` with a `texto_final`: the operator overrode it and notified |
| `operador`          | `Ana (time)`                                                                        | A real person on the team                                                                                                                          |
| `decidido_em`       | `2026-01-03T14:09:40Z`                                                              | UTC                                                                                                                                                |
| `texto_final`       | the notice actually approved, or empty                                              |                                                                                                                                                    |

Agreement (target 85%) is presumably the share of `aceitou` (_inference_: the brief does not define the formula).

## 3. How predictions are measured (`scripts/avaliar_previsao.py`, read in full)

`python3 scripts/avaliar_previsao.py --previsoes P.csv --pedidos pedidos-de-previsao.csv --chegadas chegadas-observadas.csv [--horizonte 20]`, stdlib only, Python 3.9+.

1. **Universe** = the official requests file, de-duplicated by key `(round(epoch(feita_em)), id_veiculo.strip(), stop_id.strip())`. Times are compared as instants, so any valid ISO/epoch form of the same `feita_em` matches.
2. **Your file**: rows whose key is not a request are ignored; a repeated key keeps the **first** row; a blank or unparseable `chegada_prevista` is "no prediction". Files are read as UTF-8 (BOM tolerated); `.gz`/`.xz` also accepted.
3. **Ground truth** per request: the **first** observed arrival of that `(id_veiculo, stop_id)` strictly **after** `feita_em`, if it is at most **20 minutes** after. Otherwise the request has no known answer and is left out (you can't know which; answer all).
4. Error = |predicted − observed| in minutes. A request with a known answer and no prediction **counts as a miss**.
5. **NOTA** = share of known-answer requests with error ≤ 2 min. Also printed: requests answered/blank, median, mean and p90 error (over answered ones), and NOTA by lead time (observed − `feita_em`): up to 5 min, 5 to 10, over 10.

Each request asks about one of the vehicle's **next 15 stops** on its current shape. Requests were built from what was known at `feita_em` only: vehicle had a fix on its shape at most 5 min before; stops ahead of its position + 30 m; a stop at most once per vehicle (`CHEGADAS.md`, `chegadas_observadas.py: posicoes`).

### Cut-off rule: what a prediction may use

A GPS record is available at `feita_em` only if **both**: its `datetime` < `feita_em`, **and** the `minuto_utc` of the line it sits in (the minute the server received it) < `feita_em`. Records arrive late (a fix at 11:09 may be received at 11:12). In `caso-principal` and `caso-adicional` the files already end before `feita_em`; in `exemplos` and `historico` they run past it, so any simulation must apply the rule. Other days' history may be used freely. "Os jurados leem o código."

### Reference numbers

| Dataset                                                    | Baseline (`baseline_previsao.py`) within 2 min                                               |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| caso-principal                                             | 41.4%                                                                                        |
| caso-adicional                                             | 29.0%                                                                                        |
| Rule of thumb that ignores GPS, **1.3 min per stop ahead** | 46.0% on caso-principal. "Um protótipo que não passa de 46% ainda não está usando os dados." |
| City target                                                | 90%                                                                                          |

**Baseline method**: last available fix (≤ 5 min old), straight-line distance to the stop × 1.3, divided by the vehicle's straight-line speed over the last 5 min clamped to 8 to 40 km/h; prediction = max(feita_em, fix time + d/v). It drops fixes whose `datetime` is more than 600 s before or 120 s after `minuto_utc`. It ignores the shape, the schedule and traffic: that is the floor.

## 4. Datasets

All times in files are **UTC**; Rio is UTC-3. Sizes are the compressed files (_verified_ with `ls`).

| Path (under `mobilidade/`)                                | Size              | What                                                                                                                                       |
| --------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `exemplos/linha-{629,557,483,867,863}/gps.jsonl.gz`       | 50 to 180 kB each | 90 min of one line's GPS, Sat 21/11/2026 10h to 11h30 local (minutes 13:00Z to 14:29Z, 90 lines, _verified_ for 629)                       |
| `exemplos/linha-*/pedidos-de-previsao.csv`                | 32 to 118 kB      | Requests at 13:20Z, 13:30Z, ..., 14:10Z (every 10 min, _verified_ for 863)                                                                 |
| `exemplos/linha-*/chegadas-observadas.csv`                | 43 to 119 kB      | Known answers                                                                                                                              |
| `exemplos/linha-*/guia.md`                                | 3 to 4 kB         | Reading guide, headways, lessons, baseline metrics                                                                                         |
| `caso-principal/gps-sabado-a.jsonl.xz`                    | 12.0 MB           | Whole network, "Saturday A", relabelled 2026-01-03. 910,409 records, 4,103 vehicles. Minutes 13:00Z to 14:09Z (70 lines, _verified_ for B) |
| `caso-principal/gps-sabado-b.jsonl.xz`                    | 11.7 MB           | "Saturday B", relabelled 2026-01-10. 889,361 records, 4,112 vehicles                                                                       |
| `caso-principal/pedidos-de-previsao.csv`                  | 2.8 MB            | 42,480 requests (_verified_): 21,068 at `2026-01-03T14:10:00Z` and 21,412 at `2026-01-10T14:10:00Z`, 3,304 vehicles, 300 lines. No answers |
| `caso-adicional/gps.jsonl.gz`                             | 111 kB            | Line 371 (Praça Seca - Praça Tiradentes), Saturday A only. 8,055 records, 28 vehicles. 13:00Z to 14:09Z (_verified_)                       |
| `caso-adicional/pedidos-de-previsao.csv`                  | 16 kB             | 226 requests (_verified_), all at `2026-01-03T14:10:00Z`, 16 vehicles. No answers                                                          |
| `historico/gps-2026-11-{07,14,21}.jsonl.xz`               | 15.3 to 16.2 MB   | Whole network, 10h to 11h30 local (13:00Z to 14:29Z, _verified_ for 21/11). 1,200,542 / 1,156,191 / 1,224,387 records                      |
| `historico/chegadas-observadas-2026-11-{07,14,21}.csv.gz` | 775 to 858 kB     | 73,044 / 78,438 / 71,388 arrivals (71,388 _verified_ for 21/11). 222,870 in all. For training segment times and building your own requests |
| `referencias/gtfs_schedule.zip`                           | 25.3 MB           | SMTR static GTFS                                                                                                                           |
| `referencias/modelo-{previsoes,eventos,decisoes}.csv`     | < 1 kB            | Delivery templates                                                                                                                         |
| `referencias/anexo-i-desafio-rio-2025.pdf`                | 551 kB            | Official challenge text, pp. 32 to 40                                                                                                      |
| `scripts/*.py`                                            | 3 to 8 kB         | Read, join, baseline, score, arrivals builder, live download                                                                               |

The casos are real Saturdays of 2026 in the same window, with **dates and vehicle ids replaced** (`SA-xxxxx`, `SB-xxxxx`). Positions, times of day, lines and shapes are original. Line 371 on Saturday A appears only in caso-adicional. **Trying to find the real dates or fetching those arrivals from the API disqualifies.** Learn by line, segment and time of day, never by vehicle.

More days: `scripts/baixar_gps.py` pulls windows from the live API (about a minute per minute of data, no guaranteed history). Full history: BigQuery project `rj-smtr`, dataset `monitoramento`.

### GPS file (`*.jsonl.gz` / `*.jsonl.xz`)

One JSON object per line, one line per **received** minute: `{"minuto_utc": "2026-01-03T13:00:00Z", "registros": [ ... ]}`. Python reads `.xz` with `lzma`, `.gz` with `gzip`. A record (_verified_ field names and order):

```json
{
  "id_veiculo": "SA-01300",
  "modo": "onibus",
  "servico": "371",
  "sentido": "ida",
  "latitude": -22.884844,
  "longitude": -43.314755,
  "velocidade": 8.0,
  "route_id": "",
  "trip_id": "",
  "shape_id": "n2a4",
  "direction_id": null,
  "datetime": "2026-01-03T13:00:00Z"
}
```

| Field                   | Type           | Meaning and care (DADOS.md, measured on 21/11)                                                                                |
| ----------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `minuto_utc`            | ISO UTC        | Minute the SMTR server **received** the records. Not the fix time                                                             |
| `id_veiculo`            | text           | Vehicle code (`B27001`; `SA-`/`SB-` in the casos)                                                                             |
| `modo`                  | text           | `onibus` or `vlt`. No BRT in these windows                                                                                    |
| `servico`               | text           | Line on the sign: `629`, `006`, `SP759`, `SVB685`. Leading zeros and letters; empty in part of the records                    |
| `sentido`               | text           | `ida`, `volta`, `circular` or empty (10%). Not `direction_id`                                                                 |
| `direction_id`          | 0, 1 or null   | GTFS direction; null in 92%. Don't assume `ida` = 0; derive it from `shape_id` via `trips.txt`                                |
| `latitude`, `longitude` | degrees WGS84  | Latitude first. 0.2% fall outside the city                                                                                    |
| `velocidade`            | number or null | **Unit undocumented**; values look like km/h (median 15, 99% under 61) but unconfirmed. 31% zero, 2.5% null, values up to 999 |
| `datetime`              | ISO UTC        | When the vehicle says it took the fix. Some clocks are wrong; compare with `minuto_utc`                                       |
| `route_id`              | text or null   | GTFS route; null (or `""`, _verified_) in 52%                                                                                 |
| `trip_id`               | text or null   | Filled in 47%, but only 16% exist in the GTFS                                                                                 |
| `shape_id`              | text or null   | Valid in 78%. **The reliable link to the plan**                                                                               |

Empty or null means the operator did not send it, not that the vehicle is stopped or out of service.

### Requests: `pedidos-de-previsao.csv` (_verified_ header)

`feita_em,id_veiculo,servico,stop_id,stop_name,chegada_prevista`. `feita_em` is the prediction instant (UTC); `servico` is the vehicle's line at that instant, informative only, not part of the key; `stop_id`/`stop_name` as in the GTFS; `chegada_prevista` is blank and is what you fill (UTC).

### Observed arrivals: `chegadas-observadas.csv` (_verified_ header, examples and history)

`id_veiculo,servico,shape_id,direction_id,destino,stop_sequence,stop_id,stop_name,chegada_observada`. `shape_id` is what the vehicle reported; `direction_id` and `destino` come from the GTFS for that shape; `stop_sequence` is the stop's position on the shape; `chegada_observada` is UTC. (`chegadas_observadas.py` writes an extra `modo` column; the shipped files don't have it, _verified_.)

How an observed arrival is computed (`CHEGADAS.md`): per vehicle, sort by `datetime`, de-duplicate, split into runs of the same `shape_id`; drop shapes missing from the GTFS; project stops and fixes onto `shapes.txt`; fixes more than 60 m off the shape are ignored and break the run; for consecutive fixes at most 90 s and 1,500 m apart, each stop in between gets an arrival by linear interpolation; one arrival per stop per lap; going back more than 400 m starts a new lap. Fixes whose `datetime` is more than 600 s before or 120 s after `minuto_utc` are dropped. Against fixes within 20 m of the stop: median difference 2 s, 90% under 9 s, 95% under 14 s. It is a **pass-by** time (it doesn't tell a stop from a drive-by), not an official stop record. No arrivals for VLT.

### Static GTFS (`referencias/gtfs_schedule.zip`, _verified_ file list and headers)

`agency.txt`, `calendar.txt`, `calendar_dates.txt`, `fare_attributes.txt`, `fare_rules.txt`, `feed_info.txt` (SMTR, valid 20240101 to 20261231), `frequencies.txt` (`trip_id,start_time,end_time,headway_secs,exact_times`), `routes.txt` (`route_id,agency_id,route_short_name,route_long_name,route_desc,route_type,route_color,route_text_color`), `shapes.txt` (`shape_id,shape_pt_sequence,shape_pt_lat,shape_pt_lon,shape_dist_traveled`, 18.8 MB unzipped), `stop_times.txt` (`trip_id,stop_sequence,stop_id,arrival_time,departure_time,stop_headsign,shape_dist_traveled,timepoint`, 85.6 MB unzipped), `stops.txt` (`stop_id,stop_code,stop_name,stop_desc,stop_lat,stop_lon,...`), `trips.txt` (`trip_id,route_id,service_id,trip_headsign,trip_short_name,direction_id,shape_id`).

Join path that works: **GPS `shape_id` → `trips.txt` → `stop_times.txt` → `stops.txt`** (`scripts/exemplo_juncao.py`). The line number is `trips.trip_short_name` (what `exemplo_juncao.py` matches `--servico` against; `routes.route_short_name` presumably holds the same, _unverified_). One `shape_id` serves many trips with the same stop order, so any of them gives the sequence. Saturday service: `calendar.txt` rows with `saturday` = 1. 485 of 494 lines run by headway (`frequencies.txt`): their `stop_times` times are relative to the trip start, not clock times. VLT has no `shape_id`; match it by position.

## 5. The five solved examples (Sat 21/11/2026, 13:00Z to 14:30Z)

| Line                                           | Vehicles in GPS (with arrivals) | GPS records | Requests (known answer) | Arrivals (stops) | Baseline ≤ 2 min | Median / p90 error |
| ---------------------------------------------- | ------------------------------- | ----------- | ----------------------- | ---------------- | ---------------- | ------------------ |
| 629 Irajá - Saens Peña                         | 35 (28)                         | 12,460      | 1,893 (1,158)           | 1,436 (161)      | 45.2%            | 2.37 / 8.23 min    |
| 557 Rio das Pedras - Copacabana                | 31 (26)                         | 12,679      | 1,765 (1,061)           | 967 (111)        | 38.3%            | 2.93 / 11.73 min   |
| 483 Penha - General Osório                     | 31 (28)                         | 11,197      | 1,569 (708)             | 740 (91)         | 26.1%            | 4.83 / 19.05 min   |
| 867 Barra de Guaratiba - Terminal Campo Grande | 32 (23)                         | 9,799       | 1,411 (806)             | 1,018 (144)      | 46.9%            | 2.20 / 13.23 min   |
| 863 Rio das Pedras - Barra da Tijuca           | 21 (7)                          | 3,647       | 486 (460)               | 513 (72)         | 42.6%            | 2.68 / 14.53 min   |

What they teach:

- **483: wrong clocks.** 465 records from 2 vehicles have `datetime` far from `minuto_utc`: some about 3 h off (Brasília time sent as UTC), some old records re-sent. 44% carry a `trip_id` and none exists in `trips.txt`; `shape_id` matches 90%. 10% have no GTFS shape. Worst baseline (26.1%).
- **557: `trip_id` useless, `shape_id` good.** 49% carry `trip_id`, none in the GTFS; `shape_id` matches 97%. Very uneven directions: median headway 27.8 min toward Rio das Pedras vs 3.2 min toward Copacabana.
- **629: the clean case.** `shape_id` valid 91%, `trip_id` 42%; 9% without shape. Best place to start.
- **867: bunching at a terminal.** Toward Campo Grande the median headway is 1.3 min with 8 convoys and 4 gaps (largest 34.6 min at 10h01).
- **863: circular line, poor coverage.** One shape; the same vehicle passes the same stop every lap, so a (vehicle, stop) pair repeats in the arrivals (the scorer uses the first one after `feita_em`). Arrivals cover only 7 of 21 vehicles: a missing arrival does not prove the bus didn't pass.

Each guide also gives Level 2 reference counts, measured at the stop with most passes per direction, with these definitions: **comboio** = headway under 2 min; **buraco** = headway over twice the median. They are candidates, not SMTR-confirmed events.

| Line | Direction (stop)                                                          | Passes | Median headway | Convoys | Gaps | Largest headway   |
| ---- | ------------------------------------------------------------------------- | ------ | -------------- | ------- | ---- | ----------------- |
| 483  | General Osório (Visconde de Ouro Preto)                                   | 16     | 3.7 min        | 6       | 5    | 18.7 min at 10h59 |
| 483  | Penha (Botafogo de Futebol e Regatas)                                     | 8      | 7.3 min        | 2       | 1    | 46.9 min at 10h17 |
| 557  | Rio das Pedras (Sorimã)                                                   | 4      | 27.8 min       | 0       | 0    | 41.3 min at 10h30 |
| 557  | Copacabana (Praça Serzedelo Corrêa)                                       | 17     | 3.2 min        | 5       | 6    | 15.3 min at 10h18 |
| 629  | Saens Peña (José Sombra)                                                  | 15     | 5.4 min        | 0       | 0    | 10.0 min at 11h07 |
| 629  | Irajá (Brás de Andrade Melo)                                              | 9      | 12.5 min       | 2       | 0    | 20.9 min at 11h05 |
| 863  | Circular (Terminal Alvorada :: Plataforma D42)                            | 14     | 1.8 min        | 8       | 4    | 18.0 min at 10h34 |
| 867  | Barra de Guaratiba (Clínica da Família Agenor de Miranda Araújo Neto)     | 6      | 10.5 min       | 0       | 0    | 17.3 min at 10h23 |
| 867  | Terminal Campo Grande (Terminal Mato Alto: Norte :: Sentido Campo Grande) | 14     | 1.3 min        | 8       | 4    | 34.6 min at 10h01 |

## 6. Data pitfalls (DADOS.md and the README)

| Problem                                       | Size (21/11)                                 | What to do                                                                           |
| --------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------ |
| Identical duplicate record                    | 0.7%                                         | Drop                                                                                 |
| Same vehicle and `datetime` in another record | 4.1%                                         | Keep one                                                                             |
| Vehicle switches `servico` within the window  | 225 of 3,965 vehicles                        | Treat each stretch with the line of that moment                                      |
| No valid `shape_id`                           | 22%                                          | Unknown cause (garage, deadhead, bad registry). No observed arrivals without a shape |
| More than 60 m off the shape                  | 7% of shaped records                         | Real detour or GPS error                                                             |
| Clock about 3 h off                           | 0.4%                                         | Compare `datetime` with `minuto_utc`                                                 |
| Old records re-sent                           | present                                      | `datetime` well before `minuto_utc`                                                  |
| Outside the city                              | 0.2%                                         | Drop                                                                                 |
| Absurd speed                                  | 161 records over 100                         | Don't trust `velocidade` unfiltered; derive speed from positions                     |
| Sparse GPS                                    | median 10 s between fixes, 1 in 10 over 27 s | Limits any arrival measure                                                           |
| `trip_id`                                     | 47% filled, 16% in GTFS                      | Ignore; use `shape_id`                                                               |
| GTFS by frequency                             | 485 of 494 lines                             | No clock schedule per stop; use history for segment times                            |
| No BRT in the files                           |                                              | BRT only in the live API; VLT has no shape                                           |
| Ids as numbers                                |                                              | `006` → `6` breaks joins. Read every id and `servico` as text                        |
| Volume                                        | 1.8 M records in caso-principal              | Don't assume it fits in one model call: code computes, the agent reads summaries     |

## 7. Live sources (optional, for the demo)

| Source                                         | Link                                                                                                                                                                              |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fleet API (one minute per call, up to 5 req/s) | `https://its.mobilidade.rio/v1/geolocalizacao/veiculos` (params `minuto_utc`, `limit`, `cursor`, `modo`; response `data`, `next_cursor`, `providers_status`, per `baixar_gps.py`) |
| API docs                                       | `https://its.mobilidade.rio/docs`                                                                                                                                                 |
| Static GTFS                                    | `https://dados.mobilidade.rio/gtfs/schedule`                                                                                                                                      |
| GTFS-Realtime buses (beta)                     | `https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions` (what `lib/traffic/smtr.ts` reads today)                                                                    |

`dados.mobilidade.rio/gps/sppo`, cited by the city's document, no longer answers. Cite the data as "SMTR, Prefeitura do Rio de Janeiro"; the API description has no license term, so confirm terms with SMTR before reuse outside the event. Files carry no passengers, drivers or plates.

## 8. Fit with what this repo has (_inference_, 2026-11-28 10:45)

Today `lib/traffic` reads the live GTFS-RT feed only and has no stops, shapes or schedule; `lib/agent` proposes resource allocation (reserve buses, traffic agents) from live speed and a 300 m same-line distance test for convoys. None of the three levels exists yet. The pieces worth keeping: the streaming tool-runner route and visible tool calls, and the citizen line picker. The approve/decline UI goes, since the product became autonomous (section 1). What the brief needs on top: a shape-based ETA over the dataset (Level 1 and both CSVs), a rule detector writing `eventos.csv`, a triage step on a different model with operator decisions recorded to `decisoes.csv`, and a replay clock.
