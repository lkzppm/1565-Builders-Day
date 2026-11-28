// Montagem de amostras (pedidos simulados no histórico) e treino. Usado por validate.ts e entrega.ts.
import { join } from "node:path";
import { readCsv, toX, toY, ts, type Run } from "../core.ts";
import { trainGbm, type Gbm } from "./gbm.ts";
import { CACHE, NF, ROOT, SEG_PER_STOP, calcVeiculo, estadoEm, estadosEm, tempoPrevisto, vehiclesOf, type Ctx } from "./predict.ts";
import { buildSegModel, condAt, newDayObs, observeRun, type DayObs, type SegModel } from "./segments.ts";
import type { Gtfs } from "../core.ts";

export const DIAS = ["2026-11-07", "2026-11-14", "2026-11-21"];
export const tracksPath = (nome: string) => join(CACHE, "tracks-" + nome + ".jsonl");
export const HORIZONTE = 1200;
/**
 * Teto das previsões que valem nota (CSVs de entrega e validação). Só conta pedido cuja chegada veio em até HORIZONTE, e acerto é
 * erro de até 2 min: uma previsão acima de HORIZONTE - 120 só acerta chegadas que HORIZONTE - 120 também acerta, e erra as anteriores.
 * O ETA do relatório do veículo segue no teto do modelo (TETO_S): ele não é cortado por causa da nota.
 */
export const TETO_NOTA = HORIZONTE - 120;

/** Passo 1: todas as chegadas e tempos de trecho de um arquivo de trilhas (com instante de disponibilidade). */
export async function observarDia(nome: string, gtfs: Gtfs, into: DayObs = newDayObs()): Promise<DayObs> {
  for await (const runs of vehiclesOf(tracksPath(nome), gtfs)) for (const r of runs) if (r.shape) observeRun(into, r, gtfs);
  return into;
}

export type Gabarito = Map<string, number[]>;
export async function lerGabarito(path: string): Promise<Gabarito> {
  const m: Gabarito = new Map();
  for (const r of await readCsv(path)) {
    const k = r.id_veiculo + "|" + r.stop_id;
    let a = m.get(k); if (!a) m.set(k, (a = []));
    a.push(ts(r.chegada_observada));
  }
  for (const a of m.values()) a.sort((x, y) => x - y);
  return m;
}
export const gabaritoDoDia = (dia: string) => lerGabarito(join(ROOT, "data/mobilidade/historico/chegadas-observadas-" + dia + ".csv.gz"));

/** Primeira chegada depois de T e até 20 min (critério do avaliar_previsao.py). Segundos a partir de T ou null. */
export function resposta(g: Gabarito, v: string, stop: string, T: number): number | null {
  const a = g.get(v + "|" + stop);
  if (!a) return null;
  for (const t of a) if (t > T) return t - T <= HORIZONTE ? t - T : null;
  return null;
}

export interface Amostras { n: number; X: Float32Array[]; y: number[]; f0: number[]; k: number[]; T: number[]; rec: number[]; base: number[]; semResposta: number; pedidos: number }
export const novasAmostras = (): Amostras => ({ n: 0, X: [], y: [], f0: [], k: [], T: [], rec: [], base: [], semResposta: 0, pedidos: 0 });

/** Linha de base oficial (baseline_previsao.py): reta x 1,3 / velocidade média de 5 min, limitada a 8-40 km/h. */
export function linhaDeBase(runs: Run[], T: number, lat: number, lon: number): number | null {
  const d: { t: number; lat: number; lon: number }[] = [];
  for (const r of runs) for (const p of r.pts) if (p.t < T && p.m < T && p.t >= T - 900) d.push(p);
  if (!d.length) return null;
  d.sort((a, b) => a.t - b.t);
  const l = d[d.length - 1];
  if (T - l.t > 300) return null;
  const f = d.find((p) => p.t >= l.t - 300)!;
  const dist = (a: { lat: number; lon: number }, la: number, lo: number) => Math.hypot(toX(a.lon) - toX(lo), toY(a.lat) - toY(la));
  let v = l.t > f.t ? dist(f, l.lat, l.lon) / (l.t - f.t) : 0;
  v = Math.min(Math.max(v, 8 / 3.6), 40 / 3.6);
  return Math.max(0, l.t + (1.3 * dist(l, lat, lon)) / v - T);
}

/** Passo 2: pedidos como a organização monta (posicoes) em cada T, com atributos e resposta conhecida. */
export async function amostrasDoDia(nome: string, Ts: number[], gtfs: Gtfs, seg: SegModel, dia: DayObs, gab: Gabarito, out: Amostras = novasAmostras()): Promise<Amostras> {
  const ctxs = Ts.map((T) => ({ gtfs, seg, cond: condAt(dia, T, seg, gtfs), gbm: null }) as Ctx);
  for await (const runs of vehiclesOf(tracksPath(nome), gtfs)) {
    for (let i = 0; i < Ts.length; i++) {
      const T = Ts[i];
      const est = estadoEm(runs, T);
      if (!est || !est.elegivel) continue;
      const v = calcVeiculo(est, ctxs[i]);
      if (!v) continue;
      const seen = new Set<string>();
      for (const l of v.linhas) {
        if (seen.has(l.stop)) continue;
        seen.add(l.stop);
        out.pedidos++;
        const y = resposta(gab, est.v, l.stop, T);
        if (y === null) { out.semResposta++; continue; }
        const s = gtfs.stops.get(l.stop);
        out.X.push(l.x); out.y.push(y); out.f0.push(l.baseHist); out.k.push(l.k); out.T.push(T); out.rec.push(l.baseRecent);
        out.base.push((s && linhaDeBase(runs, T, s.lat, s.lon)) ?? NaN);
        out.n++;
      }
    }
  }
  return out;
}

export function matriz(a: Amostras): { X: Float32Array; y: Float32Array; f0: Float32Array } {
  const X = new Float32Array(a.n * NF);
  for (let i = 0; i < a.n; i++) X.set(a.X[i], i * NF);
  return { X, y: Float32Array.from(a.y), f0: Float32Array.from(a.f0) };
}

export interface Nota { n: number; nota: number; f05: number; f510: number; f1020: number; n05: number; n510: number; n1020: number; mediana: number }
/** Critério do avaliar_previsao.py: fração com |erro| <= 2 min, total e por faixa do tempo real. pred NaN conta como erro. */
export function nota(pred: ArrayLike<number>, y: ArrayLike<number>): Nota {
  const c = [0, 0, 0], h = [0, 0, 0];
  const errs: number[] = [];
  for (let i = 0; i < y.length; i++) {
    const b = y[i] <= 300 ? 0 : y[i] <= 600 ? 1 : 2;
    c[b]++;
    const e = Math.abs(pred[i] - y[i]);
    if (e <= 120) h[b]++;
    if (!Number.isNaN(e)) errs.push(e);
  }
  errs.sort((a, b) => a - b);
  const n = y.length, p = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0);
  return { n, nota: p(h[0] + h[1] + h[2], n), f05: p(h[0], c[0]), f510: p(h[1], c[1]), f1020: p(h[2], c[2]), n05: c[0], n510: c[1], n1020: c[2], mediana: Math.round(errs[errs.length >> 1] ?? NaN) };
}
export const fmtNota = (r: Nota) => `${r.nota.toFixed(1)}%  (0-5: ${r.f05}% de ${r.n05} | 5-10: ${r.f510}% de ${r.n510} | 10-20: ${r.f1020}% de ${r.n1020} | n=${r.n}, erro mediano ${r.mediana}s)`;

const env = (k: string, d: number) => (process.env[k] ? Number(process.env[k]) : d);
export const GBM_OPTS = { trees: env("ONIBUS_TREES", 300), depth: env("ONIBUS_DEPTH", 6), lr: env("ONIBUS_LR", 0.1), minLeaf: env("ONIBUS_MINLEAF", 200), subsample: env("ONIBUS_SUB", 0.5) };
export function treinar(a: Amostras, opts: Record<string, number> = {}): Gbm {
  const { X, y, f0 } = matriz(a);
  return trainGbm(X, y, f0, NF, { ...GBM_OPTS, ...opts });
}
export function prever(a: Amostras, ctx: Pick<Ctx, "gbm">, teto = TETO_NOTA): Float32Array {
  const out = new Float32Array(a.n);
  for (let i = 0; i < a.n; i++) out[i] = tempoPrevisto({ x: a.X[i], baseHist: a.f0[i] } as never, ctx as Ctx, teto);
  return out;
}
export const regra78 = (a: Amostras) => a.k.map((k) => k * SEG_PER_STOP);

export interface PedidoIn { T: number; v: string; stop: string }
/** Preenche pedidos (T, veículo, ponto) com segundos até a chegada. Sem estado utilizável: regra de bolso pela ordem do pedido. */
export async function preverPedidos(nomes: string[], pedidos: PedidoIn[], ctxAt: (T: number) => Ctx, gtfs: Gtfs): Promise<{ seg: Float64Array; modelo: number; fallback: number; motivos: Record<string, number> }> {
  const byV = new Map<string, number[]>();
  pedidos.forEach((p, i) => { let a = byV.get(p.v); if (!a) byV.set(p.v, (a = [])); a.push(i); });
  const seg = new Float64Array(pedidos.length).fill(NaN);
  const motivos: Record<string, number> = {};
  for (const nome of nomes) {
    for await (const runs of vehiclesOf(tracksPath(nome), gtfs)) {
      const idx = byV.get(runs[0].v);
      if (!idx) continue;
      const porT = new Map<number, number[]>();
      for (const i of idx) { let a = porT.get(pedidos[i].T); if (!a) porT.set(pedidos[i].T, (a = [])); a.push(i); }
      for (const [T, is] of porT) {
        const cands = estadosEm(runs, T);
        if (!cands.length) continue; // outro arquivo pode ter o veículo neste T
        const ctx = ctxAt(T);
        // dois aparelhos no mesmo veículo podem informar traçados diferentes: vale o candidato que cobre mais pontos pedidos
        const want = new Set(is.map((i) => pedidos[i].stop));
        let v: ReturnType<typeof calcVeiculo> = null, cov = 0;
        for (const e of cands) {
          const c = e.shape && e.pos >= 0 ? calcVeiculo(e, ctx, 40) : null;
          if (!c) continue;
          const n = new Set(c.linhas.filter((l) => want.has(l.stop)).map((l) => l.stop)).size;
          if (n > cov) { cov = n; v = c; }
        }
        if (!v) { const mo = cands[0].motivo || "ponto_fora_dos_proximos"; motivos[mo] = (motivos[mo] ?? 0) + is.length; continue; }
        let prev = 0;
        const m = new Map<string, number>();
        for (const l of v.linhas) if (!m.has(l.stop)) { prev = Math.max(prev, tempoPrevisto(l, ctx, TETO_NOTA)); m.set(l.stop, prev); }
        for (const i of is) { const s = m.get(pedidos[i].stop); if (s !== undefined) seg[i] = s; else motivos.ponto_fora_dos_proximos = (motivos.ponto_fora_dos_proximos ?? 0) + 1; }
      }
    }
  }
  let modelo = 0, fallback = 0;
  for (const idx of byV.values()) {
    const ord = new Map<number, number>();
    for (const i of idx) {
      const o = (ord.get(pedidos[i].T) ?? 0) + 1; ord.set(pedidos[i].T, o);
      if (Number.isNaN(seg[i])) { seg[i] = Math.min(TETO_NOTA, o * SEG_PER_STOP); fallback++; } else modelo++;
    }
  }
  return { seg, modelo, fallback, motivos };
}
