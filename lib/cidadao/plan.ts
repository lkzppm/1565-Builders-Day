// The light planner of spec/07-celular.md: from one place to another by bus, BRT and metro, with
// at most one transfer, over the planned paths (public/data/bus-lines.json), the metro track and
// timetable (lib/traffic/metro.ts) and the live reading. It runs
// in the browser on every reading, so the passenger's position never leaves the device. It
// returns the engine's Plano (engine/rota/plan.ts) so the engine can replace it later. It knows
// no stops: boarding is the closest place of the path ("embarque aproximado"), walks are straight
// lines, and every time is an estimate. The metro goes beyond the engine's first version: a metro
// ride is a Perna of tipo "onibus" (any ride) with modo "metro", boarded only at stations, timed
// from the timetable.

import { slice, toLngLat, toX, toY } from "@/lib/geo/path";
import { forEachTrain } from "@/lib/traffic/metro";
import { nearestPlace } from "@/lib/traffic/places";
import {
  type Arrival,
  intervalOf,
  type Live,
  liveOf,
  METODO_ETA,
  nextArrival,
  rideSeconds,
} from "./live";
import type { NearbyData } from "./nearby";
import {
  cellKey,
  cellOf,
  type Directed,
  type Network,
  near,
  network,
  type Pass,
  stationAt,
  stationsNear,
} from "./network";
import type { Opcao, Perna, Place, Plano } from "./types";

// The engine's constants.
export const WALK_MPS = 1.2;
export const DETOUR = 1.25;
export const TRANSFER_METERS = 250;
export const TRANSFER_SLACK_S = 60;
/** Paths within this of each end are candidates. */
export const ENDS_METERS = 400;
/** Metro stations within this of each end are candidates: people walk further to the metro. */
export const METRO_ENDS_METERS = 800;
export const METODO_GRADE = "grade-horaria";
/** Up to this in a straight line, about an hour on foot, walking is offered too. */
export const WALK_OPTION_METERS = 3500;
/** A ride shorter than this is a walk with extra steps. */
const MIN_RIDE_METERS = 600;
/** Pairs of paths whose transfer gets its waits computed: the rest cannot make the top three. */
const TRANSFER_PAIRS = 60;
const TRANSFER_MUST_SAVE_S = 120;
/** A transfer arriving this much after the best direct option is not worth searching. */
const TRANSFER_SLACK_OVER_DIRECT_S = 20 * 60;
const MAX_OPTIONS = 3;
const SLOWER_THAN_FASTEST = 1.6;

export const AVISO_SEM_CAMINHO = "Não achei caminho de ônibus com até uma troca";

const RIO = { west: -43.8, east: -43.09, south: -23.09, north: -22.74 };

/** Inside the municipality's box (the one lib/traffic/smtr.ts filters fixes with). */
export const insideRio = ({ lng, lat }: { lng: number; lat: number }) =>
  lng >= RIO.west && lng <= RIO.east && lat >= RIO.south && lat <= RIO.north;

const walkS = (meters: number) => Math.round((meters * DETOUR) / WALK_MPS);
const iso = (unix: number) => new Date(Math.round(unix) * 1000).toISOString();
const coord = (lng: number, lat: number) => `${lat.toFixed(5)},${lng.toFixed(5)}`;
const minutes = (seconds: number) => {
  const m = Math.round(seconds / 60);
  return m <= 0 ? "menos de 1 min" : `${m} min`;
};

type Spot = { along: number; x: number; y: number };
type Boarding = {
  at: number;
  arrival: Arrival | null;
  interval: number | null;
  /** The metro: the wait comes from the timetable's headway. */
  planned: boolean;
};

/** A metro ride can be a single hop between stations; a bus ride under MIN_RIDE_METERS is not worth it. */
const minRide = (path: Directed) => (path.metro ? 1 : MIN_RIDE_METERS);

/**
 * When the passenger, ready at `ready`, gets on: a tracked vehicle, else half the interval; on
 * the metro, half the timetable's headway.
 */
function boarding(live: Live, p: number, along: number, ready: number, now: number): Boarding {
  const { metro } = live.net.paths[p];
  if (metro) {
    const headway = metro.line.headwaySeconds;
    return { at: ready + headway / 2, arrival: null, interval: headway, planned: true };
  }
  const arrival = nextArrival(live, p, along, ready, now);
  if (arrival) return { at: arrival.at, arrival, interval: null, planned: false };
  const interval = intervalOf(live, p);
  return { at: ready + (interval ?? 0) / 2, arrival: null, interval, planned: false };
}

type Ride = { p: number; from: Spot; to: Spot; ready: number; board: Boarding; end: number };
type Raw = { arrive: number; start: Pass; end: Pass; rides: Ride[] };

function ride(live: Live, p: number, from: Spot, to: Spot, ready: number, now: number): Ride {
  const board = boarding(live, p, from.along, ready, now);
  return { p, from, to, ready, board, end: board.at + rideSeconds(live, p, from.along, to.along) };
}

function directs(live: Live, origin: Map<number, Pass[]>, dest: Map<number, Pass[]>, now: number) {
  const out: Raw[] = [];
  for (const [p, starts] of origin) {
    const ends = dest.get(p);
    if (!ends) continue;
    let best: Raw | null = null;
    for (const start of starts)
      for (const end of ends) {
        if (end.along - start.along < minRide(live.net.paths[p])) continue;
        const leg = ride(live, p, start, end, now + walkS(start.dist), now);
        const raw = { arrive: leg.end + walkS(end.dist), start, end, rides: [leg] };
        if (!best || rank(raw) < rank(best)) best = raw;
      }
    if (best) out.push(best);
  }
  return out;
}

/** Arrival, with a first bus that has no tracked vehicle on the way sent to the end. */
const rank = (raw: Raw) => {
  const { board } = raw.rides[0];
  return raw.arrive + (board.arrival || board.planned ? 0 : 1e7);
};

function transfers(
  live: Live,
  origin: Map<number, Pass[]>,
  dest: Map<number, Pass[]>,
  now: number,
  bound: number,
) {
  const { paths } = live.net;
  // Every sample of a destination path before its alighting place, with the cheapest time from
  // there to the door (riding plus the last walk), in a TRANSFER_METERS grid. The wait at the
  // transfer is left out here and computed once per pair of paths below.
  const entries: { b: number; k: number; toDoor: number; end: Pass }[] = [];
  const grid = new Map<number, number[]>();
  let cheapest = Number.POSITIVE_INFINITY;
  for (const [b, ends] of dest) {
    const shortest = minRide(paths[b]);
    const { x, y, along } = paths[b].samples;
    for (let k = 0; k < along.length; k++) {
      let toDoor = Number.POSITIVE_INFINITY;
      let best: Pass | null = null;
      for (const end of ends) {
        if (end.along - along[k] < shortest) continue;
        const seconds = rideSeconds(live, b, along[k], end.along) + walkS(end.dist);
        if (seconds < toDoor) {
          toDoor = seconds;
          best = end;
        }
      }
      if (!best) continue;
      cheapest = Math.min(cheapest, toDoor);
      const key = cellKey(cellOf(x[k], TRANSFER_METERS), cellOf(y[k], TRANSFER_METERS));
      const bucket = grid.get(key);
      if (bucket) bucket.push(entries.length);
      else grid.set(key, [entries.length]);
      entries.push({ b, k, toDoor, end: best });
    }
  }
  type Pair = {
    lowest: number;
    start: Pass;
    board: Boarding;
    ready: number;
    k: number;
    entry: number;
    off: number;
    gap: number;
  };
  const pairs = new Map<number, Pair>();
  for (const [a, starts] of origin) {
    const first = paths[a];
    const shortest = minRide(first);
    const { x, y, along } = first.samples;
    for (const start of starts) {
      const ready = now + walkS(start.dist);
      const board = boarding(live, a, start.along, ready, now);
      for (let k = 0; k < along.length; k++) {
        if (along[k] < start.along + shortest) continue;
        const off = board.at + rideSeconds(live, a, start.along, along[k]);
        if (off + TRANSFER_SLACK_S + cheapest > bound) break;
        const cx = cellOf(x[k], TRANSFER_METERS);
        const cy = cellOf(y[k], TRANSFER_METERS);
        for (let i = cx - 1; i <= cx + 1; i++)
          for (let j = cy - 1; j <= cy + 1; j++) {
            const bucket = grid.get(cellKey(i, j));
            if (!bucket) continue;
            for (const e of bucket) {
              const entry = entries[e];
              const second = paths[entry.b];
              if (second.line === first.line) continue;
              const gap = Math.hypot(
                second.samples.x[entry.k] - x[k],
                second.samples.y[entry.k] - y[k],
              );
              if (gap > TRANSFER_METERS) continue;
              const lowest = off + walkS(gap) + TRANSFER_SLACK_S + entry.toDoor;
              if (lowest > bound) continue;
              const key = a * 65_536 + entry.b;
              const known = pairs.get(key);
              if (!known || lowest < known.lowest)
                pairs.set(key, { lowest, start, board, ready, k, entry: e, off, gap });
            }
          }
      }
    }
  }
  const out: Raw[] = [];
  const shortlist = [...pairs].sort((a, b) => a[1].lowest - b[1].lowest).slice(0, TRANSFER_PAIRS);
  for (const [key, pair] of shortlist) {
    const a = Math.floor(key / 65_536);
    const { b, k: k2, end } = entries[pair.entry];
    const first = paths[a].samples;
    const second = paths[b].samples;
    const on: Spot = { along: second.along[k2], x: second.x[k2], y: second.y[k2] };
    const leg2 = ride(live, b, on, end, pair.off + walkS(pair.gap) + TRANSFER_SLACK_S, now);
    const leg1: Ride = {
      p: a,
      from: pair.start,
      to: { along: first.along[pair.k], x: first.x[pair.k], y: first.y[pair.k] },
      ready: pair.ready,
      board: pair.board,
      end: pair.off,
    };
    out.push({ arrive: leg2.end + walkS(end.dist), start: pair.start, end, rides: [leg1, leg2] });
  }
  return out;
}

function pointOf(path: Directed, spot: Spot) {
  const [lng, lat] = toLngLat(spot.x, spot.y);
  const name = path.metro
    ? `Estação ${stationAt(path, spot.along)}`
    : `Perto de ${nearestPlace(lng, lat).name}`;
  return { lng, lat, name };
}

/** "Metrô Linha 1" for the metro, the number for a bus. */
const rideName = (path: Directed) => (path.metro ? `Metrô Linha ${path.line.slice(1)}` : path.line);

function walkLeg(
  from: { lng: number; lat: number; name: string },
  to: { lng: number; lat: number; name: string },
  start: number,
): Perna {
  const meters = Math.hypot(toX(from.lng) - toX(to.lng), toY(from.lat) - toY(to.lat));
  const seconds = walkS(meters);
  return {
    tipo: "a_pe",
    de: coord(from.lng, from.lat),
    de_nome: from.name,
    para: coord(to.lng, to.lat),
    para_nome: to.name,
    inicio: iso(start),
    fim: iso(start + seconds),
    duracao_s: seconds,
    metros: Math.round(meters),
    tracado: [
      [from.lng, from.lat],
      [to.lng, to.lat],
    ],
  };
}

const originName = (place: Place) => (place.source === "gps" ? "Sua localização" : place.label);

function build(live: Live, raw: Raw, from: Place, to: Place, now: number): Opcao {
  const pernas: Perna[] = [];
  let here = { lng: from.lng, lat: from.lat, name: originName(from) };
  let clock = now;
  let espera = 0;
  let embarcado = 0;
  let caminhada = 0;
  for (const leg of raw.rides) {
    const path: Directed = live.net.paths[leg.p];
    const on = pointOf(path, leg.from);
    const off = pointOf(path, leg.to);
    const walk = walkLeg(here, on, clock);
    pernas.push(walk);
    caminhada += walk.duracao_s;
    clock += walk.duracao_s;
    const wait = Math.max(0, Math.round(leg.board.at - clock));
    const riding = Math.round(leg.end - leg.board.at);
    const vehicle = leg.board.arrival?.vehicle ?? null;
    pernas.push({
      tipo: "onibus",
      de: coord(on.lng, on.lat),
      de_nome: on.name,
      para: coord(off.lng, off.lat),
      para_nome: off.name,
      inicio: iso(leg.board.at),
      fim: iso(leg.end),
      duracao_s: riding,
      servico: path.line,
      shape: path.key,
      ...(path.toward ? { destino: path.toward } : {}),
      id_veiculo: vehicle?.id ?? null,
      fonte_espera: vehicle
        ? "veiculo_observado"
        : leg.board.planned
          ? "intervalo_planejado"
          : "intervalo_observado",
      espera_s: wait,
      intervalo_s: leg.board.interval,
      // No stops are known, so the stop count to boarding is not either: 0 here means unknown.
      veiculo: vehicle
        ? {
            lat: vehicle.lat,
            lon: vehicle.lng,
            idade_s: Math.max(0, now - vehicle.at),
            pontos_ate_embarque: 0,
          }
        : null,
      metodo_eta: path.metro ? METODO_GRADE : METODO_ETA,
      tracado: slice(path, leg.from.along, leg.to.along),
      modo: path.mode,
    });
    espera += wait;
    embarcado += riding;
    clock = leg.end;
    here = off;
  }
  const last = walkLeg(here, { lng: to.lng, lat: to.lat, name: to.label }, clock);
  pernas.push(last);
  caminhada += last.duracao_s;
  clock += last.duracao_s;
  const rides = pernas.filter((perna) => perna.tipo === "onibus");
  const tracked = rides.map((perna) => Boolean(perna.id_veiculo));
  const linhas = rides.map((perna) => perna.servico ?? "");
  const firstWait = raw.rides[0].board;
  const names = raw.rides.map((leg) => rideName(live.net.paths[leg.p]));
  const route =
    names.length === 1
      ? `${names[0]}${firstWait.planned ? "" : " direto"}`
      : `${names[0]} e depois ${names[1]}`;
  const when = firstWait.planned
    ? `trem a cada ${minutes(firstWait.interval ?? 0)} (grade horária)`
    : firstWait.arrival
      ? `veículo a ${minutes(firstWait.at - now)}`
      : "sem veículo rastreado a caminho, espera estimada";
  // The metro's wait comes from the timetable, so an option with it is never better than "media".
  const untrackedBus = !firstWait.arrival && !firstWait.planned;
  const chegada = Math.round(clock);
  return {
    id: raw.rides.map((leg) => live.net.paths[leg.p].key).join("+"),
    chegada: iso(chegada),
    chegada_s: chegada,
    duracao_s: chegada - now,
    espera_s: espera,
    embarcado_s: embarcado,
    caminhada_s: caminhada,
    baldeacoes: rides.length - 1,
    linhas,
    observado: tracked.every(Boolean),
    confianca: untrackedBus ? "baixa" : tracked.every(Boolean) ? "alta" : "media",
    pernas,
    explicacao: `${route}, ${when}.`,
    alertas: [],
  };
}

function walkOption(from: Place, to: Place, now: number): Opcao {
  const leg = walkLeg(
    { lng: from.lng, lat: from.lat, name: originName(from) },
    { lng: to.lng, lat: to.lat, name: to.label },
    now,
  );
  return {
    id: "a-pe",
    chegada: leg.fim,
    chegada_s: now + leg.duracao_s,
    duracao_s: leg.duracao_s,
    espera_s: 0,
    embarcado_s: 0,
    caminhada_s: leg.duracao_s,
    baldeacoes: 0,
    linhas: [],
    observado: false,
    confianca: "media",
    pernas: [leg],
    explicacao: `A pé, cerca de ${leg.metros} m em linha reta.`,
    alertas: [],
  };
}

export type PlanData = NearbyData;

/** The metro lines with trains running at `now` (Unix seconds), from the timetable. */
export function metroRunning(now: number): Set<string> {
  const lines = new Set<string>();
  forEachTrain(now * 1000, (line) => lines.add(line.id));
  return lines;
}

/** Bus and BRT paths within ENDS_METERS, and stations of running metro lines within METRO_ENDS_METERS. */
function candidates(net: Network, place: Place, runs: Set<string>) {
  const x = toX(place.lng);
  const y = toY(place.lat);
  const out = near(net, x, y, ENDS_METERS);
  for (const [p, passes] of stationsNear(net, x, y, METRO_ENDS_METERS, (line) => runs.has(line)))
    out.set(p, passes);
  return out;
}

/**
 * Up to three ways by bus, BRT and metro from `from` to `to`, leaving at `now` (Unix seconds),
 * and the way on foot when it takes about an hour or less. Earliest arrival first.
 */
export function planLight(from: Place, to: Place, now: number, data: PlanData): Plano {
  const started = Date.now();
  const plano: Plano = {
    tick: iso(now),
    origem: { entrada: { lat: from.lat, lon: from.lng }, pontos: [] },
    destino: { entrada: { lat: to.lat, lon: to.lng }, pontos: [] },
    opcoes: [],
    avisos: [],
    diag: { shapes_origem: 0, shapes_destino: 0, diretas: 0, com_baldeacao: 0, ms: 0 },
  };
  const done = () => {
    plano.diag.ms = Date.now() - started;
    return plano;
  };
  if (!insideRio(from)) plano.avisos.push("A origem está fora da cidade do Rio.");
  if (!insideRio(to)) plano.avisos.push("O destino está fora da cidade do Rio.");
  if (plano.avisos.length) return done();

  const straight = Math.hypot(toX(from.lng) - toX(to.lng), toY(from.lat) - toY(to.lat));
  // Walking is its own answer beside the rides: it never takes one of their three places.
  const walk = straight < WALK_OPTION_METERS ? walkOption(from, to, now) : null;
  const options: Opcao[] = [];
  if (!data.busLines) {
    plano.avisos.push("Os traçados das linhas ainda estão carregando.");
    plano.opcoes = walk ? [walk] : [];
    return done();
  }
  const net = network(data.busLines);
  const live = liveOf(net, data);
  const runs = metroRunning(now);
  const origin = candidates(net, from, runs);
  const dest = candidates(net, to, runs);
  plano.diag.shapes_origem = origin.size;
  plano.diag.shapes_destino = dest.size;

  const direct = directs(live, origin, dest, now);
  const bestDirect = Math.min(Number.POSITIVE_INFINITY, ...direct.map((raw) => raw.arrive));
  const directByLine = new Map<string, number>();
  for (const raw of direct) {
    const line = net.paths[raw.rides[0].p].line;
    directByLine.set(
      line,
      Math.min(directByLine.get(line) ?? Number.POSITIVE_INFINITY, raw.arrive),
    );
  }
  // A transfer is only worth showing when it beats each of its lines on its own by a margin.
  const withTransfer = transfers(
    live,
    origin,
    dest,
    now,
    bestDirect + TRANSFER_SLACK_OVER_DIRECT_S,
  ).filter(
    (raw) =>
      raw.rides.every(
        (leg) =>
          (directByLine.get(net.paths[leg.p].line) ?? Number.POSITIVE_INFINITY) >
          raw.arrive + TRANSFER_MUST_SAVE_S,
      ) && raw.arrive <= bestDirect + TRANSFER_SLACK_OVER_DIRECT_S,
  );
  plano.diag.diretas = direct.length;
  plano.diag.com_baldeacao = withTransfer.length;

  // At most one option per boarding line, so the three are not one line with different transfers.
  // One far slower than the fastest is noise (a loop line, a long way round) even when tracked.
  const all = [...direct, ...withTransfer];
  const fastest = Math.min(...all.map((raw) => raw.arrive - now));
  const raws = all
    .filter((raw) => raw.arrive - now <= SLOWER_THAN_FASTEST * fastest)
    .sort((a, b) => rank(a) - rank(b));
  const boardingLines = new Set<string>();
  for (const raw of raws) {
    const line = net.paths[raw.rides[0].p].line;
    if (boardingLines.has(line)) continue;
    boardingLines.add(line);
    options.push(build(live, raw, from, to, now));
    if (boardingLines.size >= MAX_OPTIONS) break;
  }
  if (!boardingLines.size) plano.avisos.push(AVISO_SEM_CAMINHO);
  const low = (option: Opcao) => (option.confianca === "baixa" ? 1 : 0);
  const order = (a: Opcao, b: Opcao) =>
    low(a) - low(b) || a.chegada_s - b.chegada_s || a.baldeacoes - b.baldeacoes;
  const rides = options.sort(order).slice(0, MAX_OPTIONS);
  if (!walk) plano.opcoes = rides;
  else {
    // The walk goes in by arrival alone. The rule that sends a ride with no vehicle in sight to
    // the end is about rides: applied to the walk it would put an hour on foot ahead of a short
    // ride whose wait is only estimated.
    const later = rides.findIndex((option) => option.chegada_s > walk.chegada_s);
    plano.opcoes =
      later < 0 ? [...rides, walk] : [...rides.slice(0, later), walk, ...rides.slice(later)];
  }
  return done();
}
