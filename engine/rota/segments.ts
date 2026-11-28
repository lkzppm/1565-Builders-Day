// Nível Rota: grafo de trechos (par de pontos consecutivos em algum traçado), tempo típico e tempo ao vivo.
// Puro e sem dependências. CLI: node engine/rota/segments.ts build | vivo <dia> <ISO>
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { iso, loadGtfs, pointAt, readTracks, toLat, toLon, toX, toY, ts } from "../core.ts";
import type { Gtfs, Run, Shape } from "../core.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
export const RAIZ = process.env.BD_ROOT ?? (existsSync(join(process.cwd(), "data/cache/gtfs.json")) ? process.cwd() : join(AQUI, "../.."));
export const CACHE = join(RAIZ, "data/cache");
export const CACHE_ROTA = join(CACHE, "rota");
export const DIAS_HIST = ["hist-2026-11-07", "hist-2026-11-14", "hist-2026-11-21"];
export const DIAS_TODOS = [...DIAS_HIST, "principal-a", "principal-b", "adicional"];

export interface Aresta {
  i: number;
  /** "stop_a>stop_b" */ id: string;
  a: string;
  b: string;
  /** comprimento em metros (mediana entre os traçados que usam o par) */ len: number;
  /** servicos que passam, pelo GTFS */ linhas: string[];
  /** travessias no histórico (0 = sem amostra; med vira estimativa len/vel_padrao) */ n: number;
  med: number;
  p25: number;
  p75: number;
}
export interface Grafo {
  gtfs: Gtfs;
  arestas: Aresta[];
  porId: Map<string, number>;
  /** por shape: índice da aresta entre stops[k] e stops[k+1] */ shapeArestas: Map<string, Int32Array>;
  /** por stop: [shape_id, índice do ponto no shape] */ paradaShapes: Map<string, [string, number][]>;
  /** arestas que saem de cada stop */ saidas: Map<string, number[]>;
  entradas: Map<string, number[]>;
  /** m/s, usado em aresta sem amostra */ velPadrao: number;
  grade: Map<string, string[]>;
  diasTipico: string[];
}
interface SegmentosJson { gerado_em: string; dias: string[]; vel_padrao: number; arestas: [string, string, number, string[], number, number, number, number][] }

export function quantil(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const p = (sorted.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo);
}
export const mediana = (a: number[]) => quantil([...a].sort((x, y) => x - y), 0.5);
const CEL = 500;
const celula = (x: number, y: number) => Math.floor(x / CEL) + ":" + Math.floor(y / CEL);

/** Monta o grafo a partir do GTFS e, se houver, dos tempos típicos de segmentos.json. */
export function buildGrafo(gtfs: Gtfs, tipico?: SegmentosJson | null): Grafo {
  const porId = new Map<string, number>();
  const tmp: { a: string; b: string; lens: number[]; linhas: Set<string> }[] = [];
  const shapeArestas = new Map<string, Int32Array>();
  const paradaShapes = new Map<string, [string, number][]>();
  for (const s of gtfs.shapes.values()) {
    const arr = new Int32Array(Math.max(0, s.stops.length - 1));
    for (let k = 0; k < s.stops.length; k++) {
      const sid = s.stops[k].id;
      let ps = paradaShapes.get(sid);
      if (!ps) paradaShapes.set(sid, (ps = []));
      ps.push([s.id, k]);
      if (k === 0) continue;
      const id = s.stops[k - 1].id + ">" + sid;
      let i = porId.get(id);
      if (i === undefined) { i = tmp.length; porId.set(id, i); tmp.push({ a: s.stops[k - 1].id, b: sid, lens: [], linhas: new Set() }); }
      tmp[i].lens.push(s.stops[k].dist - s.stops[k - 1].dist);
      tmp[i].linhas.add(s.servico);
      arr[k - 1] = i;
    }
    shapeArestas.set(s.id, arr);
  }
  const tip = new Map<string, SegmentosJson["arestas"][number]>();
  if (tipico) for (const r of tipico.arestas) tip.set(r[0] + ">" + r[1], r);
  const velPadrao = tipico?.vel_padrao ?? 5;
  const saidas = new Map<string, number[]>(), entradas = new Map<string, number[]>();
  const arestas: Aresta[] = tmp.map((e, i) => {
    const len = Math.round(mediana(e.lens) * 10) / 10;
    const t = tip.get(e.a + ">" + e.b);
    const est = Math.max(5, Math.round(len / velPadrao));
    if (!saidas.has(e.a)) saidas.set(e.a, []);
    saidas.get(e.a)!.push(i);
    if (!entradas.has(e.b)) entradas.set(e.b, []);
    entradas.get(e.b)!.push(i);
    return { i, id: e.a + ">" + e.b, a: e.a, b: e.b, len, linhas: [...e.linhas].sort(), n: t ? t[4] : 0, med: t && t[4] > 0 ? t[5] : est, p25: t && t[4] > 0 ? t[6] : est, p75: t && t[4] > 0 ? t[7] : est };
  });
  const grade = new Map<string, string[]>();
  for (const st of gtfs.stops.values()) {
    if (!paradaShapes.has(st.id)) continue;
    const c = celula(toX(st.lon), toY(st.lat));
    if (!grade.has(c)) grade.set(c, []);
    grade.get(c)!.push(st.id);
  }
  return { gtfs, arestas, porId, shapeArestas, paradaShapes, saidas, entradas, velPadrao, grade, diasTipico: tipico?.dias ?? [] };
}

/** Pontos (com alguma linha) a até raio metros em linha reta, do mais perto ao mais longe. */
export function paradasProximas(g: Grafo, lat: number, lon: number, raio = 400): { stop: string; m: number }[] {
  const x = toX(lon), y = toY(lat), out: { stop: string; m: number }[] = [];
  const r = Math.ceil(raio / CEL);
  const cx = Math.floor(x / CEL), cy = Math.floor(y / CEL);
  for (let i = cx - r; i <= cx + r; i++) for (let j = cy - r; j <= cy + r; j++) {
    for (const sid of g.grade.get(i + ":" + j) ?? []) {
      const st = g.gtfs.stops.get(sid)!;
      const m = Math.hypot(toX(st.lon) - x, toY(st.lat) - y);
      if (m <= raio) out.push({ stop: sid, m });
    }
  }
  return out.sort((p, q) => p.m - q.m);
}

/** Travessia de uma aresta por um veículo: chegadas consecutivas (mesma volta) em pontos vizinhos do traçado. */
export interface Trav { e: number; /** chegada no ponto de saída da aresta */ t1: number; dt: number; /** disponível em T se av < T */ av: number; /** índice da corrida no Dia */ c: number }
export interface Corrida { v: string; shape: string; servico: string; /** t, m, dist dos registros no traçado (off <= 60 m), em sequência */ pts: number[] }
export interface Dia { nome: string; corridas: Corrida[]; trav: Trav[]; porAresta: Map<number, Trav[]>; t0: number; t1: number }

/** Chegadas de uma corrida com o instante em que cada uma fica disponível (mesmo algoritmo de core.arrivalsOfRun). */
export function chegadasComDisp(run: Run, shp: Shape): { q: number; t: number; av: number; volta: number }[] {
  const st = shp.stops;
  const out: { q: number; t: number; av: number; volta: number }[] = [];
  if (run.pts.length < 2) return out;
  let seen = new Set<number>();
  let prev: number | null = null, pt: number | null = null, pd = 0, pav = 0, volta = 0;
  for (const p of run.pts) {
    if (p.off > 60 || p.off < 0) { pt = null; continue; }
    if (prev !== null && p.dist < prev - 400) { seen = new Set(); pt = null; volta++; }
    const av = Math.max(p.t, p.m);
    if (pt !== null && p.t - pt > 0 && p.t - pt <= 90 && p.dist - pd > 0 && p.dist - pd <= 1500) {
      for (let q = 0; q < st.length; q++) {
        if (st[q].dist > pd && st[q].dist <= p.dist && !seen.has(q)) {
          seen.add(q);
          const f = (st[q].dist - pd) / (p.dist - pd);
          out.push({ q, t: pt + f * (p.t - pt), av: Math.max(av, pav), volta });
        }
      }
    }
    prev = p.dist; pt = p.t; pd = p.dist; pav = av;
  }
  return out;
}

export function travessiasDaCorrida(run: Run, g: Grafo, c: number): Trav[] {
  const shp = g.gtfs.shapes.get(run.shape);
  if (!shp) return [];
  const ar = g.shapeArestas.get(run.shape)!;
  const ch = chegadasComDisp(run, shp);
  const out: Trav[] = [];
  const ult = new Map<number, { t: number; av: number; volta: number }>();
  for (const a of ch) {
    const p = ult.get(a.q - 1);
    if (p && p.volta === a.volta) {
      const dt = a.t - p.t;
      if (dt >= 1 && dt <= 1800) out.push({ e: ar[a.q - 1], t1: Math.round(a.t), dt: Math.round(dt * 10) / 10, av: Math.max(a.av, p.av), c });
    }
    ult.set(a.q, a);
  }
  return out;
}

function fechaDia(nome: string, corridas: Corrida[], trav: Trav[]): Dia {
  trav.sort((p, q) => p.av - q.av);
  const porAresta = new Map<number, Trav[]>();
  let t0 = Infinity, t1 = -Infinity;
  for (const t of trav) {
    let a = porAresta.get(t.e);
    if (!a) porAresta.set(t.e, (a = []));
    a.push(t);
  }
  for (const c of corridas) if (c.pts.length) { t0 = Math.min(t0, c.pts[0]); t1 = Math.max(t1, c.pts[c.pts.length - 3]); }
  return { nome, corridas, trav, porAresta, t0, t1 };
}

/** Monta o Dia a partir de corridas projetadas (core.trackVehicle ou readTracks). Serve para replay e para dados ao vivo. */
export async function diaDeCorridas(nome: string, runs: AsyncIterable<Run> | Iterable<Run>, g: Grafo): Promise<Dia & { chegadas: number }> {
  const corridas: Corrida[] = [], trav: Trav[] = [];
  let chegadas = 0;
  for await (const run of runs) {
    if (!run.shape || !g.gtfs.shapes.has(run.shape)) continue;
    const pts: number[] = [];
    for (const p of run.pts) if (p.off >= 0 && p.off <= 60) pts.push(p.t, p.m, Math.round(p.dist));
    if (!pts.length) continue;
    const c = corridas.length;
    corridas.push({ v: run.v, shape: run.shape, servico: run.servico, pts });
    const tv = travessiasDaCorrida(run, g, c);
    for (const t of tv) trav.push(t);
    chegadas += chegadasComDisp(run, g.gtfs.shapes.get(run.shape)!).length;
  }
  return { ...fechaDia(nome, corridas, trav), chegadas };
}

export function salvarDia(d: Dia, g: Grafo, path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const base = Math.floor(d.t0);
  writeFileSync(path, JSON.stringify({
    nome: d.nome, base,
    corridas: d.corridas.map((c) => [c.v, c.shape, c.servico, c.pts.map((x, i) => (i % 3 === 2 ? x : x - base))]),
    trav: d.trav.map((t) => [g.arestas[t.e].id, t.t1 - base, t.dt, t.av - base, t.c]),
  }));
}

const diasCarregados = new Map<string, Dia>();
/** Carrega data/cache/rota/dia-<nome>.json (gerado por build). Guarda em memória no processo. */
export function carregarDia(nome: string, g: Grafo, path = join(CACHE_ROTA, "dia-" + nome + ".json")): Dia {
  const k = path;
  const ja = diasCarregados.get(k);
  if (ja) return ja;
  if (!existsSync(path)) throw new Error("Dia não encontrado em " + path + ". Rode: node engine/rota/segments.ts build");
  const raw = JSON.parse(readFileSync(path, "utf8")) as { nome: string; base: number; corridas: [string, string, string, number[]][]; trav: [string, number, number, number, number][] };
  const corridas = raw.corridas.map(([v, shape, servico, pts]) => ({ v, shape, servico, pts: pts.map((x, i) => (i % 3 === 2 ? x : x + raw.base)) }));
  const trav: Trav[] = [];
  for (const [id, t1, dt, av, c] of raw.trav) { const e = g.porId.get(id); if (e !== undefined) trav.push({ e, t1: t1 + raw.base, dt, av: av + raw.base, c }); }
  const d = fechaDia(raw.nome, corridas, trav);
  diasCarregados.set(k, d);
  return d;
}

let grafoPadrao: Grafo | null = null;
/** Grafo com tempos típicos de data/cache/rota/segmentos.json (singleton do processo). */
export function carregarGrafo(): Grafo {
  if (grafoPadrao) return grafoPadrao;
  const p = join(CACHE_ROTA, "segmentos.json");
  const tip = existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as SegmentosJson) : null;
  return (grafoPadrao = buildGrafo(loadGtfs(join(CACHE, "gtfs.json")), tip));
}

export interface OpVivo { /** janela em segundos */ janela: number; /** peso do típico, em amostras */ k: number; /** também usa as arestas vizinhas como prior */ vizinhos: boolean }
/** Escolhidos em grade (node engine/rota/eval.ts grade) nas dobras de 07/11 e 14/11; usar vizinhos não melhorou. */
export const OP_VIVO: OpVivo = { janela: 1200, k: 4, vizinhos: false };

export interface TempoAresta {
  e: number;
  id: string;
  tipico: number;
  /** tempo estimado agora, em s (encolhido para o típico) */ vivo: number;
  /** vivo / típico */ indice: number;
  /** travessias observadas na janela, disponíveis antes de T */ n: number;
  /** linhas distintas nessas travessias */ linhasObs: string[];
  /** de onde veio vivo: "vivo" (>= 1 travessia), "vizinhos", "tipico" (sem travessia recente) ou "estimado" (aresta sem histórico) */ fonte: "vivo" | "vizinhos" | "tipico" | "estimado";
}

/** Travessias da aresta disponíveis antes de T e terminadas na janela. */
export function travessiasRecentes(d: Dia, e: number, T: number, janela: number): Trav[] {
  const a = d.porAresta.get(e);
  if (!a) return [];
  let lo = 0, hi = a.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].av < T) lo = m + 1; else hi = m; }
  const out: Trav[] = [];
  for (let i = lo - 1; i >= 0 && a[i].av >= T - janela; i--) if (a[i].t1 >= T - janela) out.push(a[i]);
  return out;
}

function razaoBruta(g: Grafo, d: Dia, e: number, T: number, janela: number): { n: number; r: number; tv: Trav[] } {
  const tv = travessiasRecentes(d, e, T, janela);
  if (!tv.length) return { n: 0, r: 1, tv };
  return { n: tv.length, r: mediana(tv.map((t) => t.dt)) / g.arestas[e].med, tv };
}

/** Tempo ao vivo de uma aresta em T. Só usa travessias com av < T. */
export function tempoVivo(g: Grafo, d: Dia, e: number, T: number, op: OpVivo = OP_VIVO): TempoAresta {
  const a = g.arestas[e];
  const { n, r, tv } = razaoBruta(g, d, e, T, op.janela);
  let prior = 1, nv = 0;
  if (op.vizinhos) {
    // prior = razão mediana das arestas que chegam em a.a e saem de a.b (o mesmo corredor, antes e depois)
    const rs: number[] = [];
    for (const v of g.entradas.get(a.a) ?? []) { if (g.arestas[v].n < 5) continue; const x = razaoBruta(g, d, v, T, op.janela); if (x.n) { rs.push(Math.min(3, Math.max(0.5, x.r))); nv += x.n; } }
    for (const v of g.saidas.get(a.b) ?? []) { if (g.arestas[v].n < 5) continue; const x = razaoBruta(g, d, v, T, op.janela); if (x.n) { rs.push(Math.min(3, Math.max(0.5, x.r))); nv += x.n; } }
    if (rs.length) { const m = mediana(rs); const w = nv / (nv + 4); prior = 1 + w * 0.5 * (m - 1); }
  }
  let ratio = (n * r + op.k * prior) / (n + op.k);
  ratio = Math.min(4, Math.max(0.4, ratio));
  const linhasObs = [...new Set(tv.map((t) => d.corridas[t.c].servico))].sort();
  const fonte = n > 0 ? "vivo" : a.n === 0 ? "estimado" : nv > 0 && prior !== 1 ? "vizinhos" : "tipico";
  return { e, id: a.id, tipico: a.med, vivo: Math.round(a.med * ratio * 10) / 10, indice: Math.round(ratio * 100) / 100, n, linhasObs, fonte };
}

/** Tabela {segment_id: fator} das arestas com travessia recente, para o nível Ônibus ler. */
export function fatoresEm(g: Grafo, d: Dia, T: number, minN = 2, op: OpVivo = OP_VIVO): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of d.porAresta.keys()) { const v = tempoVivo(g, d, e, T, op); if (v.n >= minN) out[v.id] = v.indice; }
  return out;
}

export interface VeiculoPos {
  v: string; shape: string; servico: string; /** horário do último registro disponível */ t: number; dist: number; idade: number; /** índice do próximo ponto do traçado (stops.length se já passou do último) */ prox: number; lat: number; lon: number;
  /** metros avançados no traçado nos últimos 10 min de registros disponíveis desta corrida; null com menos de 2 min de histórico (não dá para dizer se anda) */
  avanco10: number | null;
}

/** Última posição disponível (t < T e m < T) de cada veículo com traçado, se tiver até maxIdade segundos. Agrupado por shape. */
export function veiculosEm(d: Dia, g: Grafo, T: number, maxIdade = 300): Map<string, VeiculoPos[]> {
  const ult = new Map<string, { c: Corrida; t: number; dist: number; avanco10: number | null }>();
  for (const c of d.corridas) {
    const p = c.pts, n = p.length / 3;
    if (!n || p[0] >= T) continue;
    let lo = 0, hi = n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (p[3 * m] < T) lo = m + 1; else hi = m; }
    let i = lo - 1;
    while (i >= 0 && !(p[3 * i + 1] < T)) i--;
    if (i < 0) continue;
    const t = p[3 * i];
    const u = ult.get(c.v);
    if (u && t <= u.t) continue;
    let j = i;
    while (j > 0 && p[3 * (j - 1)] >= t - 600 && p[3 * (j - 1) + 1] < T) j--;
    ult.set(c.v, { c, t, dist: p[3 * i + 2], avanco10: t - p[3 * j] >= 120 ? p[3 * i + 2] - p[3 * j + 2] : null });
  }
  const out = new Map<string, VeiculoPos[]>();
  for (const { c, t, dist, avanco10 } of ult.values()) {
    if (T - t > maxIdade) continue;
    const shp = g.gtfs.shapes.get(c.shape)!;
    let prox = 0;
    while (prox < shp.stops.length && shp.stops[prox].dist <= dist) prox++;
    const [x, y] = pointAt(shp, dist);
    let a = out.get(c.shape);
    if (!a) out.set(c.shape, (a = []));
    a.push({ v: c.v, shape: c.shape, servico: c.servico, t, dist, idade: T - t, prox, lat: Math.round(toLat(y) * 1e5) / 1e5, lon: Math.round(toLon(x) * 1e5) / 1e5, avanco10: avanco10 === null ? null : Math.round(avanco10) });
  }
  return out;
}

/** Contexto de um instante: memoriza tempos ao vivo e posições. Use um por (dia, T). */
export interface Instante { g: Grafo; d: Dia; T: number; op: OpVivo; tempo: (e: number) => TempoAresta; veiculos: () => Map<string, VeiculoPos[]> }
export function instante(g: Grafo, d: Dia, T: number, op: OpVivo = OP_VIVO): Instante {
  const memo = new Map<number, TempoAresta>();
  let vs: Map<string, VeiculoPos[]> | null = null;
  return {
    g, d, T, op,
    tempo: (e) => { let v = memo.get(e); if (!v) memo.set(e, (v = tempoVivo(g, d, e, T, op))); return v; },
    veiculos: () => vs ?? (vs = veiculosEm(d, g, T)),
  };
}

/**
 * ETA padrão do nível Rota: último registro disponível + soma dos tempos ao vivo dos trechos até o ponto.
 * Devolve epoch s de chegada em shape.stops[k] para todo k >= v.prox (NaN antes disso). Nunca menor que T.
 */
export function etasNoTracado(ins: Instante, v: VeiculoPos): Float64Array {
  const shp = ins.g.gtfs.shapes.get(v.shape)!;
  const ar = ins.g.shapeArestas.get(v.shape)!;
  const out = new Float64Array(shp.stops.length).fill(NaN);
  let t = v.t;
  for (let k = v.prox; k < shp.stops.length; k++) {
    if (k === 0) t += Math.max(0, shp.stops[0].dist - v.dist) / ins.g.velPadrao;
    else {
      const seg = ins.tempo(ar[k - 1]).vivo;
      const a = shp.stops[k - 1].dist, b = shp.stops[k].dist;
      t += k === v.prox ? seg * Math.min(1, Math.max(0, (b - v.dist) / Math.max(1, b - a))) : seg;
    }
    out[k] = Math.max(t, ins.T);
  }
  return out;
}

// ---------------------------------------------------------------- CLI
async function build() {
  mkdirSync(CACHE_ROTA, { recursive: true });
  const gtfs = loadGtfs(join(CACHE, "gtfs.json"));
  const g0 = buildGrafo(gtfs, null);
  const amostras = new Map<number, number[]>();
  for (const nome of DIAS_TODOS) {
    const t0 = Date.now();
    const d = await diaDeCorridas(nome, readTracks(join(CACHE, "tracks-" + nome + ".jsonl")), g0);
    salvarDia(d, g0, join(CACHE_ROTA, "dia-" + nome + ".json"));
    if (DIAS_HIST.includes(nome)) for (const t of d.trav) { let a = amostras.get(t.e); if (!a) amostras.set(t.e, (a = [])); a.push(t.dt); }
    console.log(nome + ": corridas " + d.corridas.length + ", chegadas " + d.chegadas + ", travessias " + d.trav.length + ", arestas com travessia " + d.porAresta.size + " (" + ((Date.now() - t0) / 1000).toFixed(1) + " s)");
  }
  const json = tipicoDe(g0, amostras, DIAS_HIST);
  writeFileSync(join(CACHE_ROTA, "segmentos.json"), JSON.stringify(json));
  const com = json.arestas.filter((r) => r[4] > 0).length, com5 = json.arestas.filter((r) => r[4] >= 5).length;
  console.log("segmentos.json: " + json.arestas.length + " arestas, " + com + " com amostra, " + com5 + " com n >= 5, " + json.arestas.filter((r) => r[3].length >= 3).length + " usadas por >= 3 linhas; vel_padrao " + json.vel_padrao + " m/s");
}

/** Tempo típico por aresta a partir das amostras (dt em s). */
export function tipicoDe(g: Grafo, amostras: Map<number, number[]>, dias: string[]): SegmentosJson {
  let sl = 0, st = 0;
  const linhas: SegmentosJson["arestas"] = g.arestas.map((a) => {
    const s = (amostras.get(a.i) ?? []).sort((x, y) => x - y);
    if (s.length >= 5) { sl += a.len; st += quantil(s, 0.5); }
    const r = (x: number) => Math.round(x * 10) / 10;
    return [a.a, a.b, a.len, a.linhas, s.length, s.length ? r(quantil(s, 0.5)) : 0, s.length ? r(quantil(s, 0.25)) : 0, s.length ? r(quantil(s, 0.75)) : 0];
  });
  return { gerado_em: new Date().toISOString(), dias, vel_padrao: st ? Math.round((sl / st) * 100) / 100 : 5, arestas: linhas };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cmd = process.argv[2];
  if (cmd === "build") await build();
  else if (cmd === "vivo") {
    const g = carregarGrafo(), d = carregarDia(process.argv[3] ?? "principal-a", g), T = ts(process.argv[4] ?? "2026-01-03T14:10:00Z");
    const todos = [...d.porAresta.keys()].map((e) => tempoVivo(g, d, e, T)).filter((v) => v.n >= 2).sort((p, q) => q.indice - p.indice);
    console.log(d.nome + " em " + iso(T) + ": " + todos.length + " arestas com >= 2 travessias em 20 min; " + todos.filter((v) => v.indice >= 1.5).length + " com índice >= 1,5");
    for (const v of todos.slice(0, 15)) {
      const a = g.arestas[v.e];
      console.log("  " + v.indice.toFixed(2) + "x  " + v.vivo + " s (típico " + v.tipico + " s, n=" + v.n + ")  " + (g.gtfs.stops.get(a.a)?.name ?? a.a) + " -> " + (g.gtfs.stops.get(a.b)?.name ?? a.b) + "  [" + v.linhasObs.join(",") + "]");
    }
  } else console.log("uso: node engine/rota/segments.ts build | vivo <dia> <ISO>");
}
