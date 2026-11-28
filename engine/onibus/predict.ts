// Agente Ônibus: estado do veículo em T e previsão de chegada (ETA) aos próximos pontos.
// Funções puras; o contexto (GTFS, tempos por trecho, condição do dia, modelo) é passado ou carregado do cache.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadGtfs, project, readTracks, toX, toY, type Gtfs, type Run, type Shape, type TrackPt } from "../core.ts";
import type { Eta } from "../types.ts";
import { predictGbm, type Gbm } from "./gbm.ts";
import { ORIGEM_M, arrivalsEx, median, segObsOf, segTime, speedOf, type Cond, type SegModel } from "./segments.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const CACHE = join(ROOT, "data/cache");
export const OCACHE = join(CACHE, "onibus");
export const SEG_PER_STOP = 78; // regra de bolso: 1,3 min por ponto

/** Faixas de erro por horizonte previsto (s): [limite_superior_s, p10, p90] do resíduo real - previsto, medido fora da amostra. */
export type Calib = [number, number, number][];
export interface Ctx { gtfs: Gtfs; seg: SegModel; cond: Cond | null; gbm: Gbm | null; calib?: Calib | null }

export interface Estado {
  v: string; shape: string; servico: string; sentido: string; T: number;
  /** registros disponíveis em T do trecho atual (mesmo shape) */
  pts: TrackPt[];
  last: TrackPt;
  /** posição ao longo do traçado, m (-1 sem traçado) */
  pos: number;
  idade: number;
  /** mesma regra dos pedidos oficiais: registro <= 300 s, com traçado, a <= 60 m dele */
  elegivel: boolean;
  motivo: "" | "sinal_velho" | "sem_tracado" | "fora_do_tracado";
  /** trechos anteriores do veículo com registro disponível */
  prevRuns: number;
  /** primeiro registro disponível do veículo */
  t0: number;
}

/**
 * Junta trechos do mesmo traçado separados por registros de outro aparelho/traçado (muitos veículos alternam
 * shape_id a cada registro). Trechos unidos são reprojetados em cadeia, como o script oficial faz num trecho contínuo.
 */
export function mergeRuns(runs: Run[], gtfs: Gtfs, gap = 300): Run[] {
  const out: Run[] = [];
  const open = new Map<string, Run>();
  const multi = new Set<Run>();
  for (const r of runs) {
    if (!r.pts.length) continue;
    const m = r.shape ? open.get(r.shape) : undefined;
    if (m && r.pts[0].t - m.pts[m.pts.length - 1].t <= gap) {
      for (const q of r.pts) m.pts.push(q);
      m.servico = r.servico || m.servico; m.sentido = r.sentido || m.sentido;
      multi.add(m);
      continue;
    }
    const c: Run = { ...r, pts: r.pts.slice() };
    out.push(c);
    if (r.shape) open.set(r.shape, c);
  }
  for (const m of multi) {
    const shp = gtfs.shapes.get(m.shape);
    if (!shp) continue;
    let prev: number | null = null;
    m.pts = m.pts.map((q) => {
      const [dist, off] = project(toX(q.lon), toY(q.lat), shp, prev);
      if (off <= 60) prev = dist;
      return { ...q, dist: Math.round(dist * 10) / 10, off: Math.round(off * 10) / 10 };
    });
  }
  return out;
}

/** Por que o veículo não entra na regra dos pedidos oficiais ("" = elegível): registro <= 300 s, com traçado, a <= 60 m dele. */
const motivoDe = (idade: number, shape: string, last: TrackPt): Estado["motivo"] =>
  idade > 300 ? "sinal_velho" : !shape ? "sem_tracado" : last.off > 60 || last.off < 0 ? "fora_do_tracado" : "";

/** O mesmo trecho visto de um instante anterior a est.T: só os registros que já estavam disponíveis nele. null se não havia nenhum. */
export function estadoAntes(est: Estado, T: number): Estado | null {
  const pts = est.pts.filter((q) => q.t < T && q.m < T);
  if (!pts.length) return null;
  const last = pts[pts.length - 1], idade = T - last.t, motivo = motivoDe(idade, est.shape, last);
  return { ...est, T, pts, last, pos: est.shape ? last.dist : -1, idade, elegivel: !motivo, motivo };
}

function allBefore(pts: TrackPt[], T: number) { for (const q of pts) if (!(q.m < T)) return false; return true; }

/** Estados candidatos em T (um por trecho com registro disponível nos últimos 90 s antes do mais recente), do mais recente ao mais antigo. */
export function estadosEm(runs: Run[], T: number): Estado[] {
  const c: { run: Run; pts: TrackPt[] }[] = [];
  let t0 = Infinity, tmax = -Infinity, shaped = 0;
  for (const run of runs) {
    const src = run.pts;
    let pts = src;
    if (src.length && !(src[src.length - 1].t < T && allBefore(src, T))) pts = src.filter((q) => q.t < T && q.m < T);
    if (!pts.length) continue;
    if (pts[0].t < t0) t0 = pts[0].t;
    if (pts[pts.length - 1].t > tmax) tmax = pts[pts.length - 1].t;
    if (run.shape) shaped++;
    c.push({ run, pts });
  }
  const out: Estado[] = [];
  for (const { run, pts } of c) {
    const last = pts[pts.length - 1];
    if (last.t < tmax - 90) continue;
    const idade = T - last.t;
    const motivo = motivoDe(idade, run.shape, last);
    out.push({ v: run.v, shape: run.shape, servico: run.servico, sentido: run.sentido, T, pts, last, pos: run.shape ? last.dist : -1, idade, elegivel: !motivo, motivo, prevRuns: Math.max(0, shaped - (run.shape ? 1 : 0)), t0 });
  }
  out.sort((a, b) => b.last.t - a.last.t || (b.shape ? 1 : 0) - (a.shape ? 1 : 0));
  return out;
}

/**
 * Estado de um veículo em T usando só registros disponíveis (t < T e m < T). runs = trechos do veículo em ordem.
 * Vale o trecho do registro mais recente (regra dos pedidos oficiais). Com preferirTracado, se o mais recente não tem
 * traçado mas outro aparelho do mesmo veículo informou traçado nos últimos 90 s, usa esse.
 */
export function estadoEm(runs: Run[], T: number, preferirTracado = false): Estado | null {
  const c = estadosEm(runs, T);
  if (!c.length) return null;
  if (preferirTracado && !c[0].elegivel) return c.find((e) => e.elegivel) ?? c[0];
  return c[0];
}

export const FEATS = ["k", "dist", "baseHist", "baseP25", "baseP75", "baseRecent", "cov", "minN", "baseOwn", "etaKin", "firstSegT", "j", "stopsAfter",
  "idade", "pos", "rest", "frac", "v60", "v180", "v600", "parado", "paradoTudo", "runAge", "vel", "off", "ownRatio", "nOwn", "dNext", "fracSeg", "prevRuns",
  "i0", "sinceLast", "headway", "shapeRatio", "netRatio", "winAge", "nStops", "segLen0", "vHist", "baseShape", "sinceLast1", "moveu", "ownRatio15", "inSeg", "inSegExc", "ownRatioLap",
  "naOrigem", "nFila", "frente", "sinceDep", "headDep", "dwellHist", "dwellRest", "esperaFila",
  "dRec", "dOwn", "dOwn15", "dShape", "dNet", "dKin", "faixa"];
export const NF = FEATS.length;

export interface Linha { j: number; k: number; stop: string; x: Float32Array; baseHist: number; baseRecent: number; p25: number; p75: number }
export interface Veic { shp: Shape; i0: number; v180: number; parado: number; ownRatio: number; linhas: Linha[] }

function headwayOf(shp: Shape, T: number): number {
  const loc = (((T - 3 * 3600) % 86400) + 86400) % 86400;
  let h = -1;
  for (const f of shp.freq) if (f[1] <= loc && loc < f[2] && (h < 0 || f[3] < h)) h = f[3];
  return h;
}

/** Atributos e tempos-base dos próximos k pontos (dist > pos + 30, como nos pedidos oficiais). */
export function calcVeiculo(est: Estado, ctx: Ctx, k = 15): Veic | null {
  const shp = ctx.gtfs.shapes.get(est.shape);
  if (!shp || est.pos < 0) return null;
  const { seg, cond } = ctx;
  const st = shp.stops, pos = est.pos, T = est.T, last = est.last;
  let i0 = 0;
  while (i0 < st.length && !(st[i0].dist > pos + 30)) i0++;
  const len = shp.d[shp.d.length - 1];
  // cinemática recente (só registros no traçado)
  const on = est.pts.filter((p) => p.off >= 0 && p.off <= 60);
  const vel = (w: number) => {
    let c: TrackPt | null = null;
    for (let i = on.length - 1; i >= 0; i--) { c = on[i]; if (last.t - c.t >= w) break; }
    if (!c || last.t - c.t < w / 3 || last.t - c.t <= 0) return -1;
    return Math.max(-5, Math.min(30, (pos - c.dist) / (last.t - c.t)));
  };
  const v60 = vel(60), v180 = vel(180), v600 = vel(600);
  let parado = 0, paradoTudo = 1, moveu = 0;
  for (let i = on.length - 1; i >= 0; i--) {
    if (Math.abs(on[i].dist - pos) > 30) { paradoTudo = 0; break; }
    parado = last.t - on[i].t;
  }
  if (on.length) moveu = Math.max(-2000, Math.min(60000, pos - on[0].dist));
  // ritmo próprio: últimos trechos percorridos contra o histórico
  const ownArr = arrivalsEx(est.pts, shp);
  const own = segObsOf(ownArr, shp);
  let so = 0, sh = 0, nOwn = 0;
  for (let i = own.length - 1; i >= 0 && nOwn < 5; i--) { const h = segTime(seg, shp, own[i].q)[0]; if (h > 0) { so += own[i].dt; sh += h; nOwn++; } }
  const ownRatio = nOwn && sh > 0 ? Math.max(0.3, Math.min(3, so / sh)) : -1;
  const ratioN = (n: number) => {
    let a = 0, b = 0, c = 0;
    for (let i = own.length - 1; i >= 0 && c < n; i--) { const h = segTime(seg, shp, own[i].q)[0]; if (h > 0) { a += own[i].dt; b += h; c++; } }
    return c >= 3 && b > 0 ? Math.max(0.3, Math.min(3, a / b)) : -1;
  };
  const ownRatio15 = ratioN(15), ownRatioLap = ratioN(60);
  // tempo já gasto no trecho atual (desde a passagem pelo ponto anterior) contra o típico
  let inSeg = -1, inSegExc = 0;
  const la = ownArr[ownArr.length - 1];
  if (la && i0 >= 1 && i0 < st.length && la.q === i0 - 1) {
    inSeg = Math.min(3000, T - la.t);
    const sl = st[i0].dist - st[i0 - 1].dist;
    inSegExc = Math.max(-600, Math.min(3000, inSeg - segTime(seg, shp, i0)[0] * Math.max(0, Math.min(1, (pos - st[i0 - 1].dist) / Math.max(1, sl)))));
  }
  const spd = speedOf(seg, shp.id);
  const shapeRatio = cond?.shapeRatio.get(shp.id) ?? -1;
  const since = (q: number) => { const t = cond?.lastArr.get(shp.id + "|" + q); return t === undefined ? -1 : Math.min(6000, T - t); };
  const head = headwayOf(shp, T);
  const dNext = i0 < st.length ? st[i0].dist - pos : -1;
  // Parado na origem, o que decide a chegada é a hora da saída. O que dá para saber dela em T: há quanto tempo o veículo está lá,
  // quantos do mesmo traçado chegaram antes e ainda não saíram, o ritmo das saídas de hoje e a permanência típica de outros dias.
  let naOrigem = -1, nFila = -1, frente = -1, sinceDep = -1, headDep = -1, dwellHist = -1, dwellRest = -9999, esperaFila = -9999;
  if (pos <= ORIGEM_M) {
    let desde = last.t;
    for (let i = on.length - 1; i >= 0 && on[i].dist <= ORIGEM_M; i--) desde = on[i].t;
    naOrigem = Math.min(6000, T - desde);
    if (cond) {
      nFila = 1; frente = 0;
      for (const [v, t] of cond.fila.get(shp.id) ?? []) if (v !== est.v) { nFila++; if (t < desde) frente++; }
      const sd = cond.saidas.get(shp.id);
      if (sd?.length) {
        sinceDep = Math.min(6000, T - sd[sd.length - 1]);
        const iv: number[] = [];
        for (let i = Math.max(1, sd.length - 3); i < sd.length; i++) iv.push(sd[i] - sd[i - 1]);
        if (iv.length) headDep = median(iv);
      }
    }
    const dh = seg.dwell?.[shp.id];
    if (dh) { dwellHist = dh[0]; dwellRest = dh[0] - naOrigem; }
    const H = headDep > 0 ? headDep : head;
    if (H > 0 && sinceDep >= 0 && frente >= 0) esperaFila = Math.max(-3000, Math.min(6000, (frente + 1) * H - sinceDep));
  }
  let segLen0 = -1, fracSeg = -1;
  if (i0 >= 1 && i0 < st.length) { segLen0 = st[i0].dist - st[i0 - 1].dist; fracSeg = Math.max(0, Math.min(1, dNext / segLen0)); }
  const linhas: Linha[] = [];
  let cH = 0, c25 = 0, c75 = 0, cR = 0, cS = 0, nRec = 0, minN = 1e9, first = 0;
  for (let idx = 0; idx < k && i0 + idx < st.length; idx++) {
    const j = i0 + idx;
    let h: number, p25: number, p75: number, r: number, nh: number;
    if (j === 0) {
      h = (st[0].dist - pos) / spd; p25 = h * 0.7; p75 = h * 1.5; r = h; nh = 0;
    } else {
      const s = segTime(seg, shp, j);
      const f = idx === 0 ? fracSeg : 1;
      h = s[0] * f; p25 = s[1] * f; p75 = s[2] * f; nh = s[3];
      const rec = cond ? cond.recent.get(shp.id + "|" + j) ?? cond.recent.get("p:" + st[j - 1].id + "|" + st[j].id) : undefined;
      if (rec !== undefined) { r = rec * f; nRec++; } else r = h;
    }
    if (idx === 0) first = h;
    cH += h; c25 += p25; c75 += p75; cR += r; cS += h * (shapeRatio > 0 ? shapeRatio : 1);
    if (nh < minN) minN = nh;
    const dist = st[j].dist - pos;
    // O modelo aprende a correção sobre a base histórica (cH). Cada sinal entra também já na forma dessa correção, em segundos:
    // a árvore não subtrai nem multiplica colunas, e sem isso gasta cortes para refazer a conta.
    const dRec = cR - cH, dShape = cS - cH, dNet = cH * ((cond?.netRatio ?? 1) - 1);
    const dOwn = ownRatio > 0 ? cH * (ownRatio - 1) : 0, dOwn15 = ownRatio15 > 0 ? cH * (ownRatio15 - 1) : 0;
    const dKin = v180 > 0.5 ? Math.max(-3000, Math.min(3000, dist / v180 - cH)) : 0;
    const x = new Float32Array(NF);
    x.set([idx + 1, dist, cH, c25, c75, cR, nRec / (idx + 1), minN, cH * (ownRatio > 0 ? ownRatio : 1), Math.min(3000, dist / Math.max(1, v180)), first, j, st.length - 1 - j,
      est.idade, pos, len - pos, pos / len, v60, v180, v600, parado, paradoTudo, last.t - est.pts[0].t, last.vel == null ? -1 : Math.min(120, last.vel), last.off, ownRatio, own.length, dNext, fracSeg, est.prevRuns,
      i0, since(i0), head, shapeRatio, cond?.netRatio ?? 1, T - est.t0, st.length, segLen0, dist / Math.max(1, cH), cS, since(Math.min(st.length - 1, i0 + 1)), moveu, ownRatio15, inSeg, inSegExc, ownRatioLap,
      naOrigem, nFila, frente, sinceDep, headDep, dwellHist, dwellRest, esperaFila,
      dRec, dOwn, dOwn15, dShape, dNet, dKin, c75 - c25]);
    linhas.push({ j, k: idx + 1, stop: st[j].id, x, baseHist: cH, baseRecent: cR, p25: c25, p75: c75 });
  }
  return { shp, i0, v180, parado, ownRatio, linhas };
}

/** O modelo só viu respostas de até 20 min: acima de 21 min a previsão não tem lastro. */
export const TETO_S = 1260;

/** Segundos a partir de T até a chegada. Com modelo: base histórica + correção aprendida; sem modelo: base histórica. */
export function tempoPrevisto(l: Linha, ctx: Ctx, teto = TETO_S): number {
  const y = ctx.gbm ? l.baseHist + predictGbm(ctx.gbm, l.x) : l.baseHist;
  return Math.max(1, Math.min(teto, y));
}

function etaDe(est: Estado, l: Linha, ctx: Ctx): Eta {
  const y = tempoPrevisto(l, ctx);
  let lo = l.p25 - l.baseHist, hi = l.p75 - l.baseHist;
  if (ctx.calib) for (const c of ctx.calib) if (y <= c[0]) { lo = c[1]; hi = c[2]; break; }
  return { id_veiculo: est.v, stop_id: l.stop, feita_em: est.T, chegada: est.T + y, p10: est.T + Math.max(0, y + lo), p90: est.T + y + hi, metodo: (ctx.gbm ? "trechos+gbm" : "trechos") + (ctx.cond ? "" : "-sem-cond") };
}

/**
 * Sem a condição do dia a previsão sai só do histórico e acerta menos, sem que quem chamou perceba: predict e predictAll
 * recusam. Condição de um instante posterior ao estado também é recusada, porque traz observações que ainda não existiam.
 */
function exigirCond(est: Estado, ctx: Ctx): void {
  if (!ctx.cond) throw new Error("ETA sem a condição do dia: monte ctx.cond com condAt(dia, T, seg, gtfs) antes de prever");
  if (ctx.cond.T > est.T) throw new Error(`condição do dia de ${ctx.cond.T} é posterior ao estado do veículo ${est.v} (${est.T})`);
}

/** ETAs dos próximos k pontos do veículo (vazio se não há traçado/posição). Exige ctx.cond. */
export function predictAll(est: Estado, ctx: Ctx, k = 15): Eta[] {
  exigirCond(est, ctx);
  return etasDe(est, ctx, k);
}

/**
 * O mesmo, sem exigir a condição do dia. Só para o relatório do veículo, que tem de existir mesmo sem ela:
 * nesse caso o método de cada ETA sai marcado com "-sem-cond".
 */
export function etasDe(est: Estado, ctx: Ctx, k = 15): Eta[] {
  const v = calcVeiculo(est, ctx, k);
  if (!v) return [];
  const out: Eta[] = [];
  const seen = new Set<string>();
  let prev = 0;
  for (const l of v.linhas) {
    if (seen.has(l.stop)) continue;
    seen.add(l.stop);
    const e = etaDe(est, l, ctx);
    // ordem dos pontos preservada: nunca chega a um ponto antes do anterior
    if (e.chegada < prev) e.chegada = prev;
    prev = e.chegada;
    out.push(e);
  }
  return out;
}

/** ETA do veículo a um ponto. Reutilizável por Rota e Linha. Exige ctx.cond. Ponto fora dos próximos 40 do traçado: regra de bolso. */
export function predict(est: Estado, stop_id: string, T: number, ctx: Ctx): Eta {
  // o estado traz registros de até est.T: prever para antes disso usaria dado que ainda não existia em T
  if (T < est.T) throw new Error(`predict: T (${T}) é anterior ao estado do veículo ${est.v} (${est.T}); monte o estado em T com estadoEm(runs, T)`);
  const e = T === est.T ? est : { ...est, T, idade: T - est.last.t };
  const hit = predictAll(e, ctx, 40).find((x) => x.stop_id === stop_id);
  if (hit) return hit;
  return { id_veiculo: est.v, stop_id, feita_em: T, chegada: T + 8 * SEG_PER_STOP, metodo: "fallback" };
}

let _ctx: Ctx | null = null;
/** Carrega GTFS, segmentos.json e modelo.json do cache (uma vez por processo). cond fica nulo: predict e predictAll só aceitam o contexto com a condição do dia. */
export function loadCtx(cacheDir = CACHE): Ctx {
  const gtfs = loadGtfs(join(cacheDir, "gtfs.json"));
  const sp = join(cacheDir, "onibus/segmentos.json"), mp = join(cacheDir, "onibus/modelo.json");
  const seg: SegModel = existsSync(sp) ? JSON.parse(readFileSync(sp, "utf8")) : { dias: [], shapes: {}, pairs: {}, speed: {}, speedGlobal: 5 };
  const m = existsSync(mp) ? JSON.parse(readFileSync(mp, "utf8")) : null;
  return { gtfs, seg, cond: null, gbm: m?.gbm ?? null, calib: m?.calib ?? null };
}
export function defaultCtx(): Ctx { return (_ctx ??= loadCtx()); }

/** Agrupa as trilhas por veículo (o arquivo vem com os trechos de cada veículo em sequência). Com gtfs, devolve trechos unidos (mergeRuns). */
export async function* vehiclesOf(path: string, gtfs?: Gtfs): AsyncGenerator<Run[]> {
  for await (const runs of rawVehiclesOf(path)) yield gtfs ? mergeRuns(runs, gtfs) : runs;
}
async function* rawVehiclesOf(path: string): AsyncGenerator<Run[]> {
  let cur: Run[] = [];
  const done = new Set<string>();
  for await (const run of readTracks(path)) {
    if (cur.length && cur[0].v !== run.v) {
      done.add(cur[0].v); yield cur; cur = [];
      if (done.has(run.v)) throw new Error("trilhas fora de ordem: " + run.v);
    }
    cur.push(run);
  }
  if (cur.length) yield cur;
}
