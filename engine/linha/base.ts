// Base do agente Linha: tipos, utilitários de tempo, plano (frequencies) e passagens com instante de disponibilidade.
// Puro (só loadHist faz I/O). Usa engine/core.ts e engine/types.ts sem alterá-los.
import { existsSync, readFileSync } from "node:fs";
import { iso, project } from "../core.ts";
import type { Gtfs, Run, Shape } from "../core.ts";
import type { Evento, TipoEvento } from "../types.ts";

export const TICK_S = 60;

/** Primeiro tick (minuto cheio) em que um registro (t, m) está disponível: t < T e m < T. */
export const knowTick = (t: number, m: number) => (Math.floor(Math.max(t, m) / TICK_S) + 1) * TICK_S;

/**
 * Tira os registros que chegaram depois de outro mais novo da mesma sequência (ordenada por datetime). Com o que sobra, a
 * disponibilidade não decresce ao longo da sequência: o que se conhece em qualquer tick é um prefixo dela, e rodar com o
 * arquivo inteiro dá exatamente o que o tempo real daria. Sem isso, um registro atrasado no meio troca os vizinhos das
 * passagens e o lote só "vê" 1 a 4 min depois uma passagem que o tempo real já conhecia.
 */
export function semAtrasados<P extends { t: number; m: number }>(pts: P[]): P[] {
  const fica = new Array<boolean>(pts.length);
  let minK = Infinity, todos = true;
  for (let i = pts.length - 1; i >= 0; i--) {
    const k = knowTick(pts[i].t, pts[i].m);
    fica[i] = k <= minK;
    if (!fica[i]) todos = false;
    if (k < minK) minK = k;
  }
  return todos ? pts : pts.filter((_, i) => fica[i]);
}

export function mediana(a: number[]): number {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
export const round = (x: number, d = 0) => { const f = 10 ** d; return Math.round(x * f) / f; };
/** "13:37:10Z" */
export const hz = (t: number) => iso(t).slice(11);
/** Hora local do Rio (UTC-3), "10:37". */
export const hl = (t: number) => iso(t - 3 * 3600).slice(11, 16);
/** Minutos em português: 12,5 */
export const minPt = (s: number, d = 1) => (s / 60).toFixed(d).replace(".", ",");

/** service_id do calendar.txt (U_REG seg-sex, S_REG sábado, D_REG domingo), pelo dia local. */
export function serviceIdDe(t: number): string {
  const d = new Date((t - 3 * 3600) * 1000).getUTCDay();
  return d === 0 ? "D_REG" : d === 6 ? "S_REG" : "U_REG";
}
/** Intervalo planejado (s) do traçado no instante t, ou null se não há frequencies ativo. */
export function headwayPlanejado(shp: Shape, t: number): number | null {
  const sid = serviceIdDe(t);
  const sec = (((t - 3 * 3600) % 86400) + 86400) % 86400;
  let best: number | null = null;
  for (const [s, a, b, h] of shp.freq) if (s === sid && sec >= a && sec < b && h > 0) best = best === null ? h : Math.min(best, h);
  return best;
}

/** Perfil histórico de um traçado (gerado por engine/linha/hist.ts a partir dos 3 sábados). */
/** Instante (epoch s) em que começou a faixa de frequencies vigente em t, ou null. */
export function inicioFaixaPlano(shp: Shape, t: number): number | null {
  const sid = serviceIdDe(t);
  const sec = (((t - 3 * 3600) % 86400) + 86400) % 86400;
  let best: number | null = null, ini: number | null = null;
  for (const [s, a, b, h] of shp.freq) if (s === sid && sec >= a && sec < b && h > 0 && (best === null || h < best)) { best = h; ini = t - (sec - a); }
  return ini;
}

export interface HistShape {
  /** índice (em shape.stops) do ponto de medição de intervalos */ refIdx: number;
  /** passagens no ponto de medição somadas nos dias de histórico */ nPass: number;
  /** mediana dos intervalos no ponto de medição (s) */ hwMed: number | null;
  /** seg[i] = mediana (s) do tempo entre o ponto i-1 e o ponto i */ seg: (number | null)[];
  segN: number[];
  /** tempo típico do traçado inteiro (s) */ tempoSentido: number | null;
  /** faixas de DESVIO_FAIXA_M ao longo do traçado em que veículos saem do itinerário em 2 ou mais sábados do histórico */ desvioHab?: number[];
}
export type Hist = Record<string, HistShape>;
export function loadHist(path: string): Hist {
  if (!existsSync(path)) return {};
  return JSON.parse(readFileSync(path, "utf8")) as Hist;
}
export interface Ctx { gtfs: Gtfs; hist: Hist }

export const TERMINAL_M = 300;
/** Ponto de medição: o do histórico; sem histórico, o ponto do meio do traçado. */
export function refIdx(shp: Shape, hist: Hist): number {
  const h = hist[shp.id];
  if (h && h.refIdx >= 0 && h.refIdx < shp.stops.length) return h.refIdx;
  return shp.stops.length >> 1;
}
/** Primeiro ponto a mais de TERMINAL_M do início do traçado (zona de partida = este e os 4 seguintes). */
export function partidaIdx(shp: Shape): number {
  const d0 = shp.stops[0]?.dist ?? 0;
  for (let i = 0; i < shp.stops.length; i++) if (shp.stops[i].dist - d0 >= TERMINAL_M) return i;
  return 0;
}
export const nomePonto = (gtfs: Gtfs, id: string) => gtfs.stops.get(id)?.name ?? id;

/** Tamanho da faixa (m ao longo do traçado) do perfil de desvio habitual. */
export const DESVIO_FAIXA_M = 250;

const porServico = new WeakMap<Gtfs, Map<string, Shape[]>>();
/** Todos os traçados do GTFS de um serviço (ida, volta e variantes). */
export function tracadosDoServico(gtfs: Gtfs, servico: string): Shape[] {
  let m = porServico.get(gtfs);
  if (!m) { m = new Map(); for (const s of gtfs.shapes.values()) { let a = m.get(s.servico); if (!a) m.set(s.servico, (a = [])); a.push(s); } porServico.set(gtfs, m); }
  return m.get(servico) ?? [];
}
/** Raio (m) em volta do início ou do fim de um traçado tratado como terminal ou ponto de regulagem. */
export const EXTREMO_M = 150;
export const PARECE_TERMINAL = /terminal|garagem|esta[cç][aã]o/i;
const extremos = new WeakMap<Gtfs, Float64Array>();
/**
 * Distância (m) de (x, y) ao extremo mais próximo de qualquer traçado do GTFS. O início e o fim de um traçado são
 * terminal ou ponto de regulagem de alguma linha, mesmo quando ficam no meio do traçado de outra.
 */
export function distAoExtremo(gtfs: Gtfs, x: number, y: number): number {
  let e = extremos.get(gtfs);
  if (!e) {
    e = new Float64Array(gtfs.shapes.size * 4);
    let i = 0;
    for (const s of gtfs.shapes.values()) { const n = s.x.length - 1; e[i++] = s.x[0]; e[i++] = s.y[0]; e[i++] = s.x[n]; e[i++] = s.y[n]; }
    extremos.set(gtfs, e);
  }
  let best = Infinity;
  for (let i = 0; i < e.length; i += 2) { const d = Math.hypot(e[i] - x, e[i + 1] - y); if (d < best) best = d; }
  return best;
}
const caixas = new WeakMap<Shape, [number, number, number, number]>();
/** A posição (x, y) está a até raio metros do traçado? A caixa envolvente evita projetar em traçado distante. */
export function pertoDoTracado(x: number, y: number, s: Shape, raio: number): boolean {
  let c = caixas.get(s);
  if (!c) {
    c = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < s.x.length; i++) { if (s.x[i] < c[0]) c[0] = s.x[i]; if (s.y[i] < c[1]) c[1] = s.y[i]; if (s.x[i] > c[2]) c[2] = s.x[i]; if (s.y[i] > c[3]) c[3] = s.y[i]; }
    caixas.set(s, c);
  }
  if (x < c[0] - raio || y < c[1] - raio || x > c[2] + raio || y > c[3] + raio) return false;
  return project(x, y, s)[1] <= raio;
}

export interface Passagem {
  v: string; shape: string;
  /** índice em shape.stops */ idx: number;
  /** instante da passagem (s) */ t: number;
  /** primeiro tick em que a passagem pode ser calculada */ k: number;
  /** id do trecho de origem e número da volta dentro dele */ r: number; volta: number;
}

/** Mesmo algoritmo de core.arrivalsOfRun (CHEGADAS.md), devolvendo também quando cada passagem fica disponível. */
export function passagensDoTrecho(run: Run, shp: Shape, rid: number): Passagem[] {
  const st = shp.stops;
  const out: Passagem[] = [];
  if (run.pts.length < 2) return out;
  let seen = new Set<number>();
  let prev: number | null = null, pt: number | null = null, pd = 0, pk = 0, volta = 0;
  for (const p of run.pts) {
    if (p.off > 60 || p.off < 0) { pt = null; continue; }
    if (prev !== null && p.dist < prev - 400) { seen = new Set(); pt = null; volta++; }
    const k = knowTick(p.t, p.m);
    if (pt !== null && p.t - pt > 0 && p.t - pt <= 90 && p.dist - pd > 0 && p.dist - pd <= 1500) {
      let a = 0, b = st.length;
      while (a < b) { const m = (a + b) >> 1; if (st[m].dist > pd) b = m; else a = m + 1; }
      for (let q = a; q < st.length && st[q].dist <= p.dist; q++) {
        if (seen.has(q)) continue;
        seen.add(q);
        const f = (st[q].dist - pd) / (p.dist - pd);
        out.push({ v: run.v, shape: run.shape, idx: q, t: pt + f * (p.t - pt), k: Math.max(k, pk), r: rid, volta });
      }
    }
    prev = p.dist; pt = p.t; pd = p.dist; pk = k;
  }
  return out;
}

/** Evento do nível linha: colunas de modelo-eventos.csv + campos de rastreio para dedupe e medição. */
export interface EventoLinha extends Evento {
  shape: string;
  /** chave estável de dedupe */ chave: string;
  /** tick da detecção (s) */ det: number;
  /** instante em que a regra passou a ser verdadeira no mundo (s); det - fato = latência do alerta */ fato: number;
  fonte: string;
  /** distância ao longo do traçado (m) a que o evento se refere, quando o detector a conhece */ ref_m?: number;
}

function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export function mkEvento(fonte: string, chave: string, det: number, fato: number, tipo: TipoEvento, servico: string, shape: string, v: string, stop: string, descricao: string, evidencia: string, confianca: number, modelo: string): EventoLinha {
  return {
    id_evento: "ev-" + fnv(fonte + "|" + chave), detectado_em: iso(det), tipo, servico, id_veiculo: v, stop_id: stop, descricao,
    evidencia: arquivoDe(fonte) + ": " + evidencia, confianca: Math.max(0.05, Math.min(0.95, round(confianca, 2))), modelo_detector: modelo,
    shape, chave, det, fato, fonte,
  };
}

const ARQUIVOS: Record<string, string> = {
  "principal-a": "caso-principal/gps-sabado-a.jsonl.xz",
  "principal-b": "caso-principal/gps-sabado-b.jsonl.xz",
  "adicional": "caso-adicional/gps.jsonl.gz",
};
export const arquivoDe = (fonte: string) => ARQUIVOS[fonte] ?? (fonte.startsWith("hist-") ? "historico/gps-" + fonte.slice(5) + ".jsonl.xz" : fonte);
