# Traffic in 3D: prior art, data, and what is wired

Researched and built 2026-11-28. Idea: a 3D model of sections of Rio showing traffic in real time, with an agent working on top of it. The official dataset had not been handed out when this was written; `spec/problem.md` outranks this file once it exists.

## Prior art (web search, 2026-11-28)

| Project                                            | What it is                                                                     | Takeaway                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| `nagix/mini-tokyo-3d` (MIT)                        | Real-time 3D map of Tokyo transit: Mapbox GL + three.js custom layer + deck.gl | The reference for the genre. Nothing equivalent exists for Rio        |
| `bilawalsidhu/gods-eye-view` PR #1481              | Cesium globe; added Rio buses and BRT from SMTR's GTFS-RT feeds                | Source of the feed URLs; its reviewers measured speed as m/s          |
| `apps-rafa/rio-onibus-tracker`                     | Leaflet 2D map of Rio buses, behind a login                                    | Notes the GPS API has no CORS: proxy on the server                    |
| `Miqell24/rio-bus-map`                             | MapLibre map of bus lines, map-matched to OSM (HMM)                            | Static geometry, no live positions                                    |
| `RJ-SMTR` on GitHub (`app-monitoramento-realtime`) | The transport secretariat's own monitor (GPL v3)                               | The city already watches buses; COM RIO control center opened 2026-10 |
| COR + Waze for Cities                              | The operations center receives Waze jams and incidents                         | Probably what "the traffic dataset" is (_inference_). Not public      |

Nobody found shows Rio in 3D with live traffic, and none puts an agent on it. A viewer alone is not the product (see "The agent" below).

## Live data that works today (verified from this repo)

- Buses: `https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions`
- BRT: `https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions`
- GTFS-Realtime protobuf, no key, tagged beta. A third-party issue quotes the catalog as CC BY 4.0 (_unverified_); the organizers' brief says the API description has no license term and asks to cite "SMTR, Prefeitura do Rio de Janeiro", which is what the app does. About 1,500 buses and 180 BRT vehicles at 10:00 on a Saturday. `position.speed` is **m/s**. Fixes are 30 s to a few minutes old. Rate limit per the catalog: 5 req/s, 60 req/min. No CORS.
- Route ids are internal keys (`O0849AAA0A`); the public line number needs `routes.txt` from the static GTFS at `https://dados.mobilidade.rio/gtfs/schedule` (_unverified_, from a third-party README).
- The older JSON endpoints (`/gps/sppo`, `/gps/brt`) are being switched off by 2026-11-30. Don't use them.
- Bus GPS is a **probe** of traffic, not traffic itself: a slow bus may be at a stop. Say so in the pitch.

## What is wired

| Path                       | What                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------- |
| `lib/traffic/types.ts`     | `Vehicle`, `TrafficCell`, `TrafficSnapshot`: the shape every source is normalized to    |
| `lib/traffic/smtr.ts`      | Fetches and decodes the two feeds (filters stale fixes and fixes outside the city)      |
| `lib/traffic/grid.ts`      | 400 m grid: vehicles, average speed and slow share per cell                             |
| `lib/traffic/snapshot.ts`  | `getTrafficSnapshot()`, cached 15 s in memory. Call this from agent tools too           |
| `lib/traffic/sections.ts`  | Camera presets: Cidade, Centro, Zona Sul, Zona Norte, Barra                             |
| `app/api/traffic/route.ts` | `GET /api/traffic`, the browser's proxy to the feeds                                    |
| `components/map/`          | MapLibre GL 6 (3D buildings from OpenFreeMap vector tiles, keyless) + deck.gl 9 overlay |
| `app/mapa/page.tsx`        | The page, at `/mapa`                                                                    |

Stack choice: MapLibre + deck.gl instead of three.js or Cesium, because extruded buildings come free from OSM tiles and deck.gl layers (`ColumnLayer`, `ScatterplotLayer`, later `TripsLayer`, `PathLayer`, `HeatmapLayer`) take plain arrays. vgpu stays for backdrops.

Gotchas:

- MapLibre 6 ships its worker as a separate file: `scripts/copy-map-worker.mjs` copies it to `public/maplibre/` before `dev` and `build`.
- MapLibre sets `position: relative` on its container, so the container sits inside a positioned wrapper.
- Map and layer colors are read from the tokens at runtime (`components/map/read-tokens.ts`) and re-read on theme change.
- Add a new deck.gl layer package with `pnpm add @deck.gl/<name>@9.4.2` (versions must match).

## When the dataset arrives

Write one adapter next to `smtr.ts` that returns `Vehicle[]` (or add a new type for road segments or incidents), and merge it in `snapshot.ts`. If it is Waze-style jams (line geometries with speed), draw them with `PathLayer`. If it is historical, drive `TripsLayer` with a time slider.

## The product (decided 2026-11-28, about 10:00 local)

Two views over the same live data:

- **`/painel`, for the Prefeitura**: a planning operator at COR or SMTR decides where to put scarce resources (reserve buses, traffic agents, passenger notices). The agent investigates the live fleet and files proposals with evidence; the operator approves or declines each. Nothing is dispatched: approval is recorded on screen only.
- **`/mapa`, for the citizen**: pick a line, see its vehicles now, follow one.

| Path                      | What                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------- |
| `lib/traffic/analysis.ts` | `cityOverview`, `slowSpots`, `lineStatus`, `lineDetail`: pure functions the tools call |
| `lib/traffic/places.ts`   | 45 neighborhood centers for "perto de" labels and zones (approximate)                  |
| `lib/traffic/routes.json` | route id to line number and name, from the static GTFS (`scripts/build-routes.mjs`)    |
| `lib/agent/prompt.ts`     | System prompt (pt-BR, byte-stable for caching)                                         |
| `lib/agent/tools.ts`      | Six `betaZodTool`s; each reports its start and end to the request's stream             |
| `lib/agent/events.ts`     | The NDJSON event types shared by route and page                                        |
| `app/api/agent/route.ts`  | Tool Runner on `claude-opus-5-5`, streaming, `maxDuration` 300                         |
| `components/painel/`      | Dashboard, agent panel (steps, proposals, approve/decline), `useAgent`                 |
| `components/cidadao/`     | Line picker (ui-sdk Combobox) and vehicle list                                         |

Surface choice: Tool Runner in a route handler (the playbook's default), because every tool is a function over data this app already holds. Managed Agents would add a sandbox the job does not need.

State on 2026-11-28 10:15 local: the tools and their error path are tested on live data, and the UI is checked in a browser. **The agent loop itself has not been run against the API**, because no key was available in the build session. First thing to do with a key: run "Analisar a cidade agora" and read what it does.

Not found: an open real-time feed for metro, train or VLT.

## Live map in 3D, metro estimate (2026-11-28, afternoon)

What the map draws now (`components/map/`):

| Path                           | What                                                                                                  |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `vehicle-motion.ts`            | Buses and BRT glide from where they are drawn to their newest fix over one poll (20 s), never past it |
| `metro-frame.ts`               | Estimated trains placed car by car along the track on every frame                                     |
| `traffic-layers.ts`            | Columns (city zoom), dots far out, `SimpleMeshLayer` models from zoom 13, metro track and stations    |
| `traffic-map.tsx`              | One `requestAnimationFrame` loop, the "Camadas" toggle (Ônibus, Metrô, Agentes) and the bottom dock   |
| `lib/traffic/metro.ts`         | The estimator: a pure function of time, tested in `metro.test.ts`                                     |
| `lib/traffic/metro-lines.json` | Track and stations of lines 1, 2 and 4 from OpenStreetMap (`scripts/build-metro.mjs`, Overpass API)   |

Metro, re-checked 2026-11-28 by web search: **no open real-time feed** for MetrôRio (nothing on data.rio, dados.gov.br, dados.mobilidade.rio; a third-party project, `saviobrendler/ramal`, says the same for SuperVia trains). So trains are **estimated** from published hours and headways, and labeled as such in the tooltip, the status line and the legend:

- Hours: Monday to Saturday 05:00 to 24:00 (MetrôRio weekend notices in 2026, e.g. https://diariodotransporte.com.br/2026/07/25/metrorio-tem-alteracoes-no-atendimento-deste-fim-de-semana-25-e-26/). Sundays 07:00 to 23:00 is the usual timetable, not re-checked. Holidays are not modeled.
- Headways: about 5 min on lines 1 and 2 (https://www.penaestrada.blog.br/como-usar-o-metro-no-rio-de-janeiro/, undated); line 4 6 min 30 s (https://diariodotransporte.com.br/2017/03/24/linhas-1-e-4-do-metro-do-rio-de-janeiro-terao-ligacao-direta/); the concession caps it at 10 min.
- Line 4 runs Jardim Oceânico to General Osório in about 15.5 min (https://www.terra.com.br/noticias/infograficos/metro-rio/trajeto-01.htm), which sets its speed. Lines 1 and 2: 40 and 42 km/h between stations, 25 s per stop, six cars: assumptions.
- In real operation lines 1 and 4 run through as one service and line 2 shares line 1's track from Central to Botafogo; the estimate runs each line on its own.

Estimated trains are merged on the client (`components/map/use-traffic.ts`) and carry `estimated: true`: they never enter `/api/traffic`, the congestion cells or `lib/traffic/analysis.ts`. `TrafficStats` counts GPS vehicles only.
