// Pure logic of the /previsao replay: what the passenger sees at a simulated instant, the error of
// each prediction once its bus has been observed at the stop, and the running scoreboard.
// Times are seconds since the start of the window (doc.inicio). Nothing here reads an observed
// arrival later than the simulated clock.

export type ReplayDoc = {
  versao: number;
  linha: string;
  nome: string;
  dia: string;
  inicio: number;
  fim: number;
  passo: number;
  modelo: {
    metodo: string;
    treino: string[];
    amostras: number;
    arvores: number;
    faixas: [number, number, number][];
  };
  sentidos: { shape: string; destino: string; pontos: number[] }[];
  // [stop_id, name, lat, lon]
  pontos: [string, string, number | null, number | null][];
  veiculos: string[];
  // [made at, flat rows of (vehicle, stop, s to predicted arrival, s to p10, s to p90)]
  ticks: [number, number[]][];
  // [vehicle, stop, observed at]
  chegadas: [number, number, number][];
};

export type ReplayIndexFile = {
  dia: string;
  treino: string[];
  linhas: {
    linha: string;
    nome: string;
    arquivo: string;
    previsoes: number;
    chegadas: number;
    pontos: number;
    veiculos: number;
  }[];
};

// The challenge's criteria (scripts/avaliar_previsao.py): a prediction is answered by the first
// observed arrival of that vehicle at that stop after it was made, up to 20 minutes later, and it
// is right when it misses by 2 minutes or less.
export const TOLERANCE_S = 120;
export const HORIZON_S = 1200;
const ROW = 5;

export type Scored = {
  madeAt: number;
  vehicle: number;
  stop: number;
  predictedAt: number;
  observedAt: number;
  // predicted minus observed: negative when the bus came later than predicted
  error: number;
};

export type Upcoming = {
  vehicle: number;
  madeAt: number;
  predictedAt: number;
  earliestAt: number;
  latestAt: number;
};

export type Arrived = {
  vehicle: number;
  observedAt: number;
  // predictions this arrival answers, oldest first
  predictions: Scored[];
  hits: number;
};

export type Score = { hits: number; total: number };

export type ReplayIndex = {
  doc: ReplayDoc;
  arrivals: Map<string, number[]>;
  arrivalsByStop: Map<number, [vehicle: number, observedAt: number][]>;
  // every prediction with a known answer, by the instant its answer was observed
  scored: Scored[];
  scoredByStop: Map<number, Scored[]>;
};

const key = (vehicle: number, stop: number) => `${vehicle}|${stop}`;

export function isHit(error: number) {
  return Math.abs(error) <= TOLERANCE_S;
}

function answerOf(arrivals: Map<string, number[]>, vehicle: number, stop: number, madeAt: number) {
  const times = arrivals.get(key(vehicle, stop));
  if (!times) return null;
  for (const t of times) if (t > madeAt) return t - madeAt <= HORIZON_S ? t : null;
  return null;
}

export function indexReplay(doc: ReplayDoc): ReplayIndex {
  const arrivals = new Map<string, number[]>();
  const arrivalsByStop = new Map<number, [number, number][]>();
  for (const [vehicle, stop, t] of doc.chegadas) {
    const k = key(vehicle, stop);
    const times = arrivals.get(k);
    if (times) times.push(t);
    else arrivals.set(k, [t]);
    const atStop = arrivalsByStop.get(stop);
    if (atStop) atStop.push([vehicle, t]);
    else arrivalsByStop.set(stop, [[vehicle, t]]);
  }
  for (const times of arrivals.values()) times.sort((a, b) => a - b);
  for (const atStop of arrivalsByStop.values()) atStop.sort((a, b) => a[1] - b[1]);

  const scored: Scored[] = [];
  for (const [madeAt, rows] of doc.ticks) {
    for (let i = 0; i < rows.length; i += ROW) {
      const vehicle = rows[i];
      const stop = rows[i + 1];
      const observedAt = answerOf(arrivals, vehicle, stop, madeAt);
      if (observedAt === null) continue;
      const predictedAt = madeAt + rows[i + 2];
      scored.push({
        madeAt,
        vehicle,
        stop,
        predictedAt,
        observedAt,
        error: predictedAt - observedAt,
      });
    }
  }
  scored.sort((a, b) => a.observedAt - b.observedAt || a.madeAt - b.madeAt);
  const scoredByStop = new Map<number, Scored[]>();
  for (const s of scored) {
    const list = scoredByStop.get(s.stop);
    if (list) list.push(s);
    else scoredByStop.set(s.stop, [s]);
  }
  return { doc, arrivals, arrivalsByStop, scored, scoredByStop };
}

// Index of the last tick made at or before "now", or -1 before the first one.
export function tickIndexAt(doc: ReplayDoc, now: number) {
  let lo = 0;
  let hi = doc.ticks.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (doc.ticks[mid][0] <= now) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

// Buses the engine expected at the stop, by its latest prediction at "now", soonest first. A bus
// already observed at the stop leaves this list and shows up in arrivedAt.
export function upcomingAt(index: ReplayIndex, stop: number, now: number): Upcoming[] {
  const tick = tickIndexAt(index.doc, now);
  if (tick < 0) return [];
  const [madeAt, rows] = index.doc.ticks[tick];
  const out: Upcoming[] = [];
  for (let i = 0; i < rows.length; i += ROW) {
    if (rows[i + 1] !== stop) continue;
    const vehicle = rows[i];
    const observedAt = answerOf(index.arrivals, vehicle, stop, madeAt);
    if (observedAt !== null && observedAt <= now) continue;
    out.push({
      vehicle,
      madeAt,
      predictedAt: madeAt + rows[i + 2],
      earliestAt: madeAt + rows[i + 3],
      latestAt: madeAt + rows[i + 4],
    });
  }
  return out.sort((a, b) => a.predictedAt - b.predictedAt || a.vehicle - b.vehicle);
}

// Arrivals already observed at the stop at "now", latest first, each with the predictions it answers.
export function arrivedAt(index: ReplayIndex, stop: number, now: number): Arrived[] {
  const scored = index.scoredByStop.get(stop) ?? [];
  const out: Arrived[] = [];
  for (const [vehicle, observedAt] of index.arrivalsByStop.get(stop) ?? []) {
    if (observedAt > now) break;
    const predictions = scored
      .filter((s) => s.vehicle === vehicle && s.observedAt === observedAt)
      .sort((a, b) => a.madeAt - b.madeAt);
    out.push({
      vehicle,
      observedAt,
      predictions,
      hits: predictions.filter((s) => isHit(s.error)).length,
    });
  }
  return out.reverse();
}

// How many predictions whose answer has already been observed at "now" were right, for one stop or the whole line.
export function scoreAt(index: ReplayIndex, now: number, stop?: number): Score {
  const list = stop === undefined ? index.scored : (index.scoredByStop.get(stop) ?? []);
  let hits = 0;
  let total = 0;
  for (const s of list) {
    if (s.observedAt > now) break;
    total++;
    if (isHit(s.error)) hits++;
  }
  return { hits, total };
}

const clock = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const clockSeconds = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

// Rio's wall clock for an instant of the window.
export function formatClock(doc: Pick<ReplayDoc, "inicio">, at: number, seconds = false) {
  return (seconds ? clockSeconds : clock).format(new Date((doc.inicio + at) * 1000));
}

export function minutesUntil(at: number, now: number) {
  return Math.max(0, Math.round((at - now) / 60));
}

export function formatDuration(seconds: number) {
  const s = Math.round(Math.abs(seconds));
  if (s < 60) return `${s} s`;
  const rest = s % 60;
  return rest ? `${Math.floor(s / 60)} min ${rest} s` : `${s / 60} min`;
}

export function percent(score: Score) {
  return score.total ? Math.round((1000 * score.hits) / score.total) / 10 : null;
}
