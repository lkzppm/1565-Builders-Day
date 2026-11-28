// Tempos por trecho (ponto -> ponto seguinte do mesmo traçado): observações, modelo histórico e condição do dia.
import type { Gtfs, Run, Shape, TrackPt } from "../core.ts";

export interface ArrivalEx { q: number; stop: string; t: number; /** utilizável em T se av < T */ av: number; lap: number }

/** Mesmo algoritmo de arrivalsOfRun (CHEGADAS.md), devolvendo também índice do ponto, volta e instante de disponibilidade. */
export function arrivalsEx(pts: TrackPt[], shp: Shape): ArrivalEx[] {
  const st = shp.stops;
  const out: ArrivalEx[] = [];
  let seen = new Set<number>();
  let lap = 0;
  let prev: number | null = null;
  let pp: TrackPt | null = null;
  for (const p of pts) {
    if (p.off > 60 || p.off < 0) { pp = null; continue; }
    if (prev !== null && p.dist < prev - 400) { seen = new Set(); pp = null; lap++; }
    if (pp !== null && p.t - pp.t > 0 && p.t - pp.t <= 90 && p.dist - pp.dist > 0 && p.dist - pp.dist <= 1500) {
      for (let q = 0; q < st.length; q++) {
        const sd = st[q].dist;
        if (sd > p.dist) break;
        if (sd > pp.dist && !seen.has(q)) {
          seen.add(q);
          const f = (sd - pp.dist) / (p.dist - pp.dist);
          out.push({ q, stop: st[q].id, t: pp.t + f * (p.t - pp.t), av: Math.max(p.t, p.m, pp.m), lap });
        }
      }
    }
    prev = p.dist; pp = p;
  }
  return out;
}

/** Tempo observado no trecho que termina no ponto q do traçado (do ponto q-1 ao q). */
export interface Obs { shape: string; q: number; a: string; b: string; t: number; av: number; dt: number; len: number }
/** Até esta distância do início do traçado o veículo ainda está no ponto de partida (m). */
export const ORIGEM_M = 150;
/**
 * Uma permanência de um veículo na origem do traçado: os registros [t, m] feitos lá e o primeiro registro adiante
 * (tDep; avDep é quando ele fica disponível). Infinity se o trecho acaba na origem.
 */
export interface Park { shape: string; v: string; pts: [number, number][]; tDep: number; avDep: number }
export interface DayObs { obs: Obs[]; arr: { key: string; t: number; av: number }[]; park: Park[] }
export const newDayObs = (): DayObs => ({ obs: [], arr: [], park: [] });

export function parksOf(pts: TrackPt[], shape: string, v: string): Park[] {
  const out: Park[] = [];
  let cur: Park | null = null;
  for (const p of pts) {
    if (p.off > 60 || p.off < 0) continue;
    if (p.dist <= ORIGEM_M) {
      if (!cur) out.push((cur = { shape, v, pts: [], tDep: Infinity, avDep: Infinity }));
      cur.pts.push([p.t, p.m]);
    } else if (cur) { cur.tDep = p.t; cur.avDep = Math.max(p.t, p.m); cur = null; }
  }
  return out;
}

export function segObsOf(arr: ArrivalEx[], shp: Shape): Obs[] {
  const out: Obs[] = [];
  for (let i = 1; i < arr.length; i++) {
    const a = arr[i - 1], b = arr[i];
    if (a.lap !== b.lap || b.q !== a.q + 1 || !(b.t > a.t)) continue;
    out.push({ shape: shp.id, q: b.q, a: a.stop, b: b.stop, t: b.t, av: Math.max(a.av, b.av), dt: b.t - a.t, len: shp.stops[b.q].dist - shp.stops[a.q].dist });
  }
  return out;
}

export function observeRun(day: DayObs, run: Run, gtfs: Gtfs): void {
  const shp = gtfs.shapes.get(run.shape);
  if (!shp || run.pts.length < 2) return;
  const arr = arrivalsEx(run.pts, shp);
  for (const a of arr) day.arr.push({ key: shp.id + "|" + a.q, t: a.t, av: a.av });
  for (const o of segObsOf(arr, shp)) day.obs.push(o);
  for (const pk of parksOf(run.pts, shp.id, run.v)) day.park.push(pk);
}

/** [mediana, p25, p75, n] em segundos */
export type Stat = [number, number, number, number];
export interface SegModel {
  dias: string[];
  /** shape -> por índice de ponto q, tempo do trecho q-1 -> q */
  shapes: Record<string, (Stat | null)[]>;
  /** "stopA|stopB" -> tempo, somando todos os traçados que passam pelos dois pontos em sequência */
  pairs: Record<string, Stat>;
  /** velocidade típica por traçado, m/s */
  speed: Record<string, number>;
  speedGlobal: number;
  /** traçado -> tempo na origem, do primeiro registro lá até o primeiro adiante (>= 3 permanências). Ausente em modelos antigos. */
  dwell?: Record<string, Stat>;
}

export function quantile(sorted: ArrayLike<number>, p: number): number {
  const n = sorted.length;
  if (!n) return NaN;
  const x = p * (n - 1), i = Math.floor(x), f = x - i;
  return i + 1 < n ? sorted[i] * (1 - f) + sorted[i + 1] * f : sorted[n - 1];
}
export const median = (a: number[]) => quantile([...a].sort((x, y) => x - y), 0.5);
const r1 = (x: number) => Math.round(x * 10) / 10;
function stat(a: number[]): Stat { a.sort((x, y) => x - y); return [r1(quantile(a, 0.5)), r1(quantile(a, 0.25)), r1(quantile(a, 0.75)), a.length]; }

export function buildSegModel(days: DayObs[], dias: string[] = []): SegModel {
  const bs = new Map<string, Map<number, number[]>>();
  const bp = new Map<string, number[]>();
  const sp = new Map<string, number[]>();
  const all: number[] = [];
  for (const d of days) for (const o of d.obs) {
    let m = bs.get(o.shape); if (!m) bs.set(o.shape, (m = new Map()));
    let a = m.get(o.q); if (!a) m.set(o.q, (a = []));
    a.push(o.dt);
    const k = o.a + "|" + o.b;
    let b = bp.get(k); if (!b) bp.set(k, (b = []));
    b.push(o.dt);
    if (o.dt >= 5 && o.len > 50) {
      const v = o.len / o.dt;
      let s = sp.get(o.shape); if (!s) sp.set(o.shape, (s = []));
      s.push(v); all.push(v);
    }
  }
  const shapes: SegModel["shapes"] = {};
  for (const [s, m] of bs) {
    const arr: (Stat | null)[] = [];
    for (const [q, a] of m) { while (arr.length <= q) arr.push(null); arr[q] = stat(a); }
    shapes[s] = arr;
  }
  const pairs: SegModel["pairs"] = {};
  for (const [k, a] of bp) pairs[k] = stat(a);
  const speed: Record<string, number> = {};
  for (const [s, a] of sp) if (a.length >= 10) speed[s] = Math.round(median(a) * 100) / 100;
  const dw = new Map<string, number[]>();
  for (const d of days) for (const pk of d.park) if (Number.isFinite(pk.tDep)) {
    let a = dw.get(pk.shape); if (!a) dw.set(pk.shape, (a = []));
    a.push(pk.tDep - pk.pts[0][0]);
  }
  const dwell: Record<string, Stat> = {};
  for (const [s, a] of dw) if (a.length >= 3) dwell[s] = stat(a);
  return { dias, shapes, pairs, speed, speedGlobal: all.length ? Math.round(median(all) * 100) / 100 : 5, dwell };
}

export const speedOf = (m: SegModel, shape: string) => m.speed[shape] ?? m.speedGlobal;

/** Tempo típico do trecho q-1 -> q. Preferência: traçado (n>=5), par de pontos, o que existir, distância / velocidade típica. */
export function segTime(m: SegModel, shp: Shape, q: number): Stat {
  const s = m.shapes[shp.id]?.[q] ?? null;
  if (s && s[3] >= 5) return s;
  const p = m.pairs[shp.stops[q - 1].id + "|" + shp.stops[q].id];
  if (p && (!s || p[3] > s[3])) return p;
  if (s) return s;
  const t = (shp.stops[q].dist - shp.stops[q - 1].dist) / speedOf(m, shp.id);
  return [t, t * 0.7, t * 1.5, 0];
}

/** Condição do dia no instante T: só observações com av < T. */
export interface Cond {
  T: number;
  /** "shape|q" e "p:stopA|stopB" -> mediana das até 3 últimas observações dos últimos 40 min */
  recent: Map<string, number>;
  /** "shape|q" -> última passagem de qualquer veículo */
  lastArr: Map<string, number>;
  /** razão observado/histórico por traçado (>= 3 obs) e da rede */
  shapeRatio: Map<string, number>;
  netRatio: number;
  /** traçado -> veículos parados na origem em T (id -> desde quando), pelo que já estava disponível */
  fila: Map<string, Map<string, number>>;
  /** traçado -> instantes das saídas da origem já disponíveis em T, em ordem */
  saidas: Map<string, number[]>;
}

export function condAt(day: DayObs, T: number, seg: SegModel, gtfs: Gtfs, janela = 2400): Cond {
  const g = new Map<string, [number, number][]>();
  const rs = new Map<string, number[]>();
  const all: number[] = [];
  const push = (k: string, o: Obs) => { let a = g.get(k); if (!a) g.set(k, (a = [])); a.push([o.t, o.dt]); };
  for (const o of day.obs) {
    if (!(o.av < T) || o.t < T - janela) continue;
    push(o.shape + "|" + o.q, o);
    push("p:" + o.a + "|" + o.b, o);
    const shp = gtfs.shapes.get(o.shape);
    if (!shp) continue;
    const h = segTime(seg, shp, o.q);
    if (h[3] >= 3 && h[0] >= 10) {
      const r = Math.min(4, Math.max(0.25, o.dt / h[0]));
      let a = rs.get(o.shape); if (!a) rs.set(o.shape, (a = []));
      a.push(r); all.push(r);
    }
  }
  const recent = new Map<string, number>();
  for (const [k, a] of g) {
    a.sort((x, y) => x[0] - y[0]);
    recent.set(k, median(a.slice(-3).map((x) => x[1])));
  }
  const lastArr = new Map<string, number>();
  for (const a of day.arr) if (a.av < T && a.t < T) { const c = lastArr.get(a.key); if (c === undefined || a.t > c) lastArr.set(a.key, a.t); }
  const shapeRatio = new Map<string, number>();
  for (const [s, a] of rs) if (a.length >= 3) shapeRatio.set(s, median(a));
  const fila = new Map<string, Map<string, number>>();
  const sai = new Map<string, Set<number>>();
  for (const pk of day.park) {
    let first = -1, last = -1;
    for (const [t, m] of pk.pts) if (t < T && m < T) { if (first < 0) first = t; last = t; }
    if (first < 0) continue;
    if (pk.avDep < T) { let s = sai.get(pk.shape); if (!s) sai.set(pk.shape, (s = new Set())); s.add(pk.tDep); continue; }
    // sem registro novo há mais de 5 min: não dá para dizer que continua lá (mesmo limite do sinal velho)
    if (T - last > 300) continue;
    let f = fila.get(pk.shape); if (!f) fila.set(pk.shape, (f = new Map()));
    const c = f.get(pk.v);
    if (c === undefined || first < c) f.set(pk.v, first);
  }
  const saidas = new Map<string, number[]>();
  for (const [s, a] of sai) saidas.set(s, [...a].sort((x, y) => x - y));
  return { T, recent, lastArr, shapeRatio, netRatio: all.length >= 20 ? median(all) : 1, fila, saidas };
}
