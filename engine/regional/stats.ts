// Estatísticas mínimas por linha calculadas das trilhas, até o agente Linha entregar os Relatorio dele.
// Tudo respeita a regra de dados: só registro com t < T e m < T (availableAt).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { arrivalsOfRun, availableAt, type Gtfs, iso, readTracks, type Run, type Shape, toLat, toLon, toX, toY } from "../core.ts";
import type { Relatorio } from "../types.ts";
import { buildRegionIndex, type RegiaoId } from "./regions.ts";

export interface VehPos { v: string; dist: number; lat: number; lon: number; t: number }
export interface ShapeStat {
  shape: string; dir: string; destino: string; len_m: number; pontos: number;
  headway_plan_s: number;
  /** velocidade comercial (m/s, inclui paradas, exclui 300 m de cada terminal) e de onde veio */
  vel_ms: number; vel_fonte: "gps" | "mediana-da-rede";
  tempo_s: number;
  /** veículos com posição válida no traçado nos últimos 5 min, do mais adiantado ao mais atrasado */
  veiculos: VehPos[];
  /** ponto de referência (mais passagens na janela) e intervalos observados nele */
  stop_ref: string | null; headways_s: number[];
  inicio: [number, number]; // lat, lon do primeiro vértice (terminal de partida)
}
export interface LineStats {
  servico: string; regiao: RegiaoId;
  /** veículos distintos do servico em operação: registro nos últimos 10 min E deslocamento >= 200 m nesse período (com ou sem traçado) */
  n_ativa: number; n_sem_shape: number;
  /** veículos do servico com registro recente mas parados (garagem, terminal, quebra): não contam como oferta */
  n_parados: number;
  /** ceil(ciclo / headway planejado) */
  n_plan: number;
  ciclo_s: number;
  headway_plan_s: number;
  headway_obs_s: number | null;
  cv: number; cv_fonte: "gps" | "padrao" | "linha";
  pontos: number;
  shapes: ShapeStat[];
  /** todos os veículos ativos do servico com última posição (para escolher qual mover) */
  veiculos: VehPos[];
}
export interface Snapshot { tick: string; T: number; janela_s: number; linhas: LineStats[]; sem_plano: number; vel_rede_ms: number }

export interface StatsOpts { janela_s?: number; ativo_s?: number; pos_s?: number; folgaTerminal?: number; cvPadrao?: number; cvMax?: number; moveuM?: number }

export function serviceIdAt(T: number): string {
  const dow = new Date((T - 10800) * 1000).getUTCDay();
  return dow === 6 ? "S_REG" : dow === 0 ? "D_REG" : "U_REG";
}
/** Intervalo planejado (s) do traçado no instante T (hora local = UTC-3), ou null se não há frequência ativa. */
export function planHeadway(s: Shape, T: number): number | null {
  const sid = serviceIdAt(T);
  const loc = (((T - 10800) % 86400) + 86400) % 86400;
  let best: number | null = null;
  for (const [id, a, b, h] of s.freq) {
    if (id !== sid) continue;
    if ((loc >= a && loc < b) || (loc + 86400 >= a && loc + 86400 < b)) best = best === null ? h : Math.min(best, h);
  }
  return best;
}
const median = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function cvOf(h: number[]): number | null {
  if (h.length < 4) return null;
  const mu = h.reduce((a, b) => a + b, 0) / h.length;
  if (mu <= 0) return null;
  return Math.sqrt(h.reduce((a, b) => a + (b - mu) ** 2, 0) / h.length) / mu;
}

/** Uma passada (streaming) pelas trilhas. Aceita o gerador de readTracks ou um array em memória (route handler). */
export async function computeLineStats(runs: AsyncIterable<Run> | Iterable<Run>, gtfs: Gtfs, T: number, o: StatsOpts = {}): Promise<Snapshot> {
  const janela = o.janela_s ?? 3600, ativo = o.ativo_s ?? 600, posS = o.pos_s ?? 300, folga = o.folgaTerminal ?? 1.1;
  const cvPadrao = o.cvPadrao ?? 0.5, cvMax = o.cvMax ?? 1;
  const last = new Map<string, { t: number; servico: string; shape: string; dist: number; off: number; lat: number; lon: number }>();
  const spd = new Map<string, Map<string, [number, number]>>();
  const arr = new Map<string, Map<string, [number, string][]>>();
  const first = new Map<string, { t: number; lat: number; lon: number }>();
  for await (const run of runs) {
    const pts = run.pts.filter((p) => p.t >= T - janela && availableAt(p, T));
    if (!pts.length) continue;
    const lp = pts[pts.length - 1];
    for (const p of pts) if (p.t >= T - ativo) { const f = first.get(run.v); if (!f || p.t < f.t) first.set(run.v, { t: p.t, lat: p.lat, lon: p.lon }); break; }
    const cur = last.get(run.v);
    if (!cur || lp.t > cur.t) last.set(run.v, { t: lp.t, servico: run.servico, shape: run.shape, dist: lp.dist, off: lp.off, lat: lp.lat, lon: lp.lon });
    const shp = run.shape ? gtfs.shapes.get(run.shape) : undefined;
    if (!shp || pts.length < 2) continue;
    const L = shp.d[shp.d.length - 1];
    let sv = spd.get(run.shape);
    if (!sv) spd.set(run.shape, (sv = new Map()));
    let acc = sv.get(run.v);
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i];
      if (p.off < 0 || p.off > 60 || q.off < 0 || q.off > 60) continue;
      const dt = q.t - p.t, dd = q.dist - p.dist;
      if (!(dt > 0 && dt <= 90 && dd >= 0 && dd <= 1500)) continue;
      if (p.dist < 300 || q.dist > L - 300) continue;
      if (!acc) sv.set(run.v, (acc = [0, 0]));
      acc[0] += dd; acc[1] += dt;
    }
    for (const a of arrivalsOfRun({ ...run, pts }, gtfs)) {
      let m = arr.get(a.shape);
      if (!m) arr.set(a.shape, (m = new Map()));
      let l = m.get(a.stop);
      if (!l) m.set(a.stop, (l = []));
      l.push([a.t, a.v]);
    }
  }
  // velocidade por traçado: mediana entre veículos com pelo menos 1 km medido
  const shapeSpeed = new Map<string, number>();
  for (const [sid, m] of spd) {
    const vs = [...m.values()].filter(([d, t]) => d >= 1000 && t > 0).map(([d, t]) => d / t).filter((v) => v > 1 && v < 25);
    if (vs.length) shapeSpeed.set(sid, median(vs));
  }
  const velRede = median([...shapeSpeed.values()]) || 4.5;
  const idx = buildRegionIndex(gtfs);
  const byServ = new Map<string, Shape[]>();
  for (const s of gtfs.shapes.values()) { const a = byServ.get(s.servico); if (a) a.push(s); else byServ.set(s.servico, [s]); }
  const vehByShape = new Map<string, VehPos[]>(), vehByServ = new Map<string, VehPos[]>(), semShape = new Map<string, number>(), parados = new Map<string, number>();
  for (const [v, r] of last) {
    if (r.t < T - ativo || !r.servico) continue;
    const vp = { v, dist: Math.round(r.dist), lat: r.lat, lon: r.lon, t: r.t };
    const f = first.get(v);
    const moveu = f ? Math.hypot(toX(r.lon) - toX(f.lon), toY(r.lat) - toY(f.lat)) : 0;
    if (moveu < (o.moveuM ?? 200)) { parados.set(r.servico, (parados.get(r.servico) ?? 0) + 1); continue; }
    const a = vehByServ.get(r.servico); if (a) a.push(vp); else vehByServ.set(r.servico, [vp]);
    if (!r.shape) semShape.set(r.servico, (semShape.get(r.servico) ?? 0) + 1);
    else if (r.off >= 0 && r.off <= 60 && r.t >= T - posS) { const b = vehByShape.get(r.shape); if (b) b.push(vp); else vehByShape.set(r.shape, [vp]); }
  }
  const linhas: LineStats[] = [];
  let semPlano = 0;
  for (const [servico, shapes] of byServ) {
    const perDir = new Map<string, { s: Shape; h: number; n: number }>();
    for (const s of shapes) {
      const h = planHeadway(s, T);
      if (h === null || s.stops.length < 2) continue;
      const n = vehByShape.get(s.id)?.length ?? 0;
      const c = perDir.get(s.dir);
      if (!c || n > c.n || (n === c.n && s.stops.length > c.s.stops.length)) perDir.set(s.dir, { s, h, n });
    }
    if (!perDir.size) { semPlano++; continue; }
    const sts: ShapeStat[] = [];
    const allH: number[] = [];
    const stopSet = new Set<string>();
    for (const { s, h } of perDir.values()) {
      const L = s.d[s.d.length - 1];
      const vel = shapeSpeed.get(s.id);
      // ponto de referência: mais passagens, fora dos 300 m de terminal
      let ref: string | null = null, refN = 0, refT: number[] = [];
      const m = arr.get(s.id);
      if (m) for (const st of s.stops) {
        if (st.dist < 300 || st.dist > L - 300) continue;
        const l = m.get(st.id);
        if (!l || l.length <= refN) continue;
        l.sort((a, b) => a[0] - b[0]);
        const seen = new Map<string, number>(), ts: number[] = [];
        for (const [t, v] of l) { const pv = seen.get(v); if (pv !== undefined && t - pv < 600) continue; seen.set(v, t); ts.push(t); }
        if (ts.length > refN) { refN = ts.length; ref = st.id; refT = ts; }
      }
      const hs: number[] = [];
      for (let i = 1; i < refT.length; i++) hs.push(Math.round(refT[i] - refT[i - 1]));
      allH.push(...hs);
      for (const st of s.stops) stopSet.add(st.id);
      sts.push({ shape: s.id, dir: s.dir, destino: s.headsign, len_m: Math.round(L), pontos: s.stops.length, headway_plan_s: h,
        vel_ms: Math.round((vel ?? velRede) * 100) / 100, vel_fonte: vel ? "gps" : "mediana-da-rede", tempo_s: Math.round(L / (vel ?? velRede)),
        veiculos: (vehByShape.get(s.id) ?? []).sort((a, b) => b.dist - a.dist), stop_ref: ref, headways_s: hs, inicio: [toLat(s.y[0]), toLon(s.x[0])] });
    }
    const ciclo = Math.round(sts.reduce((a, s) => a + s.tempo_s, 0) * folga);
    const hplan = Math.round(sts.reduce((a, s) => a + s.headway_plan_s, 0) / sts.length);
    const cv = cvOf(allH);
    linhas.push({ servico, regiao: idx.linhas.get(servico)?.regiao ?? "zona-norte", n_ativa: vehByServ.get(servico)?.length ?? 0, n_sem_shape: semShape.get(servico) ?? 0, n_parados: parados.get(servico) ?? 0,
      n_plan: Math.ceil(ciclo / hplan), ciclo_s: ciclo, headway_plan_s: hplan, headway_obs_s: allH.length ? Math.round(median(allH)) : null,
      cv: Math.round(Math.min(cv ?? cvPadrao, cvMax) * 100) / 100, cv_fonte: cv === null ? "padrao" : "gps", pontos: stopSet.size, shapes: sts, veiculos: vehByServ.get(servico) ?? [] });
  }
  linhas.sort((a, b) => a.servico.localeCompare(b.servico));
  return { tick: iso(T), T, janela_s: janela, linhas, sem_plano: semPlano, vel_rede_ms: Math.round(velRede * 100) / 100 };
}

/**
 * Interface com o nível Linha: sobrepõe às estatísticas próprias o que vier nos Relatorio de linha.
 * A Linha publica um relatório por traçado ("linha:<servico>:<shape_id>") com frota_ativa, frota_planejada, cv_headway, tempo_ciclo_s,
 * headway_plan_s e headway_obs_s (engine/linha/agent.ts). frota_ativa e frota_planejada são por sentido, então somam; a frota planejada
 * só substitui a daqui quando todos os sentidos que o Regional modela trouxeram a sua. Os nomes antigos (n_ativa, n_plan, cv, ciclo_s)
 * continuam aceitos, já por linha. Geometria e posições continuam vindo do snapshot.
 */
export function applyLineReports(linhas: LineStats[], rels: Relatorio[]): LineStats[] {
  const by = new Map<string, Relatorio[]>();
  for (const r of rels) { if (r.nivel !== "linha") continue; const s = r.agente.split(":")[1]; if (!s) continue; const a = by.get(s); if (a) a.push(r); else by.set(s, [r]); }
  const num = (rs: Relatorio[], k: string) => rs.map((r) => r.metricas[k]).filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return linhas.map((l) => {
    const rs = by.get(l.servico);
    if (!rs) return l;
    const out = { ...l };
    const soma = (a: number[]) => a.reduce((x, y) => x + y, 0);
    const na = num(rs, "n_ativa"), np = num(rs, "n_plan"), hp = num(rs, "headway_plan_s"), ho = num(rs, "headway_obs_s");
    const cv = [...num(rs, "cv"), ...num(rs, "cv_headway")], ci = [...num(rs, "ciclo_s"), ...num(rs, "tempo_ciclo_s")];
    const fa = num(rs, "frota_ativa"), comPlano = rs.filter((r) => typeof r.metricas.frota_planejada === "number" && Number.isFinite(r.metricas.frota_planejada));
    if (na.length) out.n_ativa = Math.max(...na); else if (fa.length) out.n_ativa = soma(fa);
    if (np.length) out.n_plan = Math.max(...np);
    else if (comPlano.length && l.shapes.every((s) => comPlano.some((r) => r.agente.split(":").slice(2).join(":") === s.shape))) out.n_plan = soma(comPlano.map((r) => r.metricas.frota_planejada as number));
    if (hp.length) out.headway_plan_s = hp.reduce((a, b) => a + b, 0) / hp.length;
    if (ho.length) out.headway_obs_s = ho.reduce((a, b) => a + b, 0) / ho.length;
    if (cv.length) { out.cv = cv.reduce((a, b) => a + b, 0) / cv.length; out.cv_fonte = "linha"; }
    if (ci.length) out.ciclo_s = Math.max(...ci);
    return out;
  });
}

export const CACHE_DIR = new URL("../../data/cache/", import.meta.url).pathname;
/** Snapshot de um arquivo de trilhas (nome: principal-a, hist-2026-11-21...) em T, com cache em data/cache/regional/. */
export async function snapshotFromFile(nome: string, gtfs: Gtfs, T: number, o: StatsOpts = {}, useCache = true): Promise<Snapshot> {
  const dir = CACHE_DIR + "regional/";
  const f = dir + "stats-" + nome + "-" + iso(T).replace(/[:]/g, "") + ".json";
  if (useCache && existsSync(f) && !Object.keys(o).length) return JSON.parse(readFileSync(f, "utf8")) as Snapshot;
  const snap = await computeLineStats(readTracks(CACHE_DIR + "tracks-" + nome + ".jsonl"), gtfs, T, o);
  if (!Object.keys(o).length) { mkdirSync(dir, { recursive: true }); writeFileSync(f, JSON.stringify(snap)); }
  return snap;
}
