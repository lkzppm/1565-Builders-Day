// Núcleo compartilhado do engine: leitura de GPS e GTFS, projeção no traçado, regra de disponibilidade.
// Sem dependências. Roda em Node 26 (TypeScript nativo) e nos route handlers do Next.
import { spawn } from "node:child_process";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import type { Readable } from "node:stream";

export const LAT0 = -22.9;
export const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
export const KY = 110540;
export const toX = (lon: number) => (lon + 43.2) * KX;
export const toY = (lat: number) => (lat - LAT0) * KY;
export const toLon = (x: number) => x / KX - 43.2;
export const toLat = (y: number) => y / KY + LAT0;

/** ISO 8601 -> epoch em segundos. Sem fuso é tratado como UTC. */
export function ts(s: string): number {
  const hasTz = /(Z|[+-]\d\d:?\d\d)$/.test(s);
  return Date.parse(hasTz ? s : s + "Z") / 1000;
}
export const iso = (t: number) => new Date(Math.round(t) * 1000).toISOString().replace(".000Z", "Z");

export interface ShapeStop { seq: number; id: string; dist: number }
export interface Shape {
  id: string;
  servico: string;
  routeId: string;
  dir: string;
  headsign: string;
  x: Float64Array;
  y: Float64Array;
  d: Float64Array;
  stops: ShapeStop[];
  /** [service_id, inicio_s, fim_s, headway_s] de frequencies.txt */
  freq: [string, number, number, number][];
}
export interface Stop { id: string; name: string; lat: number; lon: number }
export interface Gtfs { stops: Map<string, Stop>; shapes: Map<string, Shape> }

/** Abre texto de .xz, .gz ou arquivo puro como stream de linhas. */
export function openLines(path: string): AsyncIterable<string> {
  let input: Readable;
  if (path.endsWith(".xz")) input = spawn("xz", ["-dc", path], { stdio: ["ignore", "pipe", "inherit"] }).stdout;
  else if (path.endsWith(".gz")) input = createReadStream(path).pipe(createGunzip());
  else input = createReadStream(path);
  return createInterface({ input, crlfDelay: Infinity });
}

export function parseCsvLine(line: string): string[] {
  if (!line.includes('"')) return line.split(",");
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

/** Lê um CSV (puro, .gz ou .xz) como objetos. Identificadores ficam como texto. */
export async function readCsv(path: string): Promise<Record<string, string>[]> {
  const rows: Record<string, string>[] = [];
  let head: string[] | null = null;
  for await (const raw of openLines(path)) {
    const line = head ? raw : raw.replace(/^﻿/, "");
    if (!line) continue;
    const cols = parseCsvLine(line);
    if (!head) { head = cols; continue; }
    const o: Record<string, string> = {};
    for (let i = 0; i < head.length; i++) o[head[i]] = cols[i] ?? "";
    rows.push(o);
  }
  return rows;
}

export function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}

/**
 * Distância ao longo do traçado do ponto mais próximo. Mesmo critério de chegadas_observadas.py:
 * com prev, prefere o candidato dentro da janela [prev+lo, prev+hi] se estiver a até 60 m.
 */
export function project(px: number, py: number, s: Shape, prev: number | null = null, lo = -150, hi = 2500): [number, number] {
  const { x, y, d } = s;
  const n = x.length - 1;
  let bestOff = Infinity;
  let bestAlong = 0;
  const scan = (i0: number, i1: number, wLo: number, wHi: number) => {
    for (let i = i0; i < i1; i++) {
      const ax = x[i], ay = y[i];
      const vx = x[i + 1] - ax, vy = y[i + 1] - ay;
      let l2 = vx * vx + vy * vy;
      if (l2 === 0) l2 = 1e-9;
      let t = ((px - ax) * vx + (py - ay) * vy) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = ax + t * vx - px, qy = ay + t * vy - py;
      const off = Math.sqrt(qx * qx + qy * qy);
      if (off < bestOff) {
        const along = d[i] + t * Math.sqrt(l2);
        if (along >= wLo && along <= wHi) { bestOff = off; bestAlong = along; }
      }
    }
  };
  if (prev !== null) {
    const wLo = prev + lo, wHi = prev + hi;
    // segmentos cujo intervalo [d[i], d[i+1]] cruza a janela
    let a = 0, b = n;
    while (a < b) { const m = (a + b) >> 1; if (d[m + 1] < wLo) a = m + 1; else b = m; }
    let e = a;
    while (e < n && d[e] <= wHi) e++;
    scan(a, e, wLo, wHi);
    if (bestOff <= 60) return [bestAlong, bestOff];
    bestOff = Infinity;
  }
  scan(0, n, -Infinity, Infinity);
  return [bestAlong, bestOff];
}

/** Posição (x, y) no traçado a uma distância ao longo dele. */
export function pointAt(s: Shape, dist: number): [number, number] {
  const { x, y, d } = s;
  let a = 0, b = d.length - 1;
  if (dist <= 0) return [x[0], y[0]];
  if (dist >= d[b]) return [x[b], y[b]];
  while (b - a > 1) { const m = (a + b) >> 1; if (d[m] <= dist) a = m; else b = m; }
  const f = d[b] > d[a] ? (dist - d[a]) / (d[b] - d[a]) : 0;
  return [x[a] + f * (x[b] - x[a]), y[a] + f * (y[b] - y[a])];
}

interface GtfsCache {
  stops: Record<string, [string, number, number]>;
  shapes: Record<string, { info: [string, string, string, string]; xy: number[]; stops: [number, string, number][]; freq: [string, number, number, number][] }>;
}

/** Carrega o GTFS compacto gerado por engine/build-cache.ts. */
export function loadGtfs(cachePath: string): Gtfs {
  if (!existsSync(cachePath)) throw new Error("GTFS compacto não encontrado em " + cachePath + ". Rode: node engine/build-cache.ts gtfs");
  const raw = JSON.parse(readFileSync(cachePath, "utf8")) as GtfsCache;
  const stops = new Map<string, Stop>();
  for (const [id, [name, lat, lon]] of Object.entries(raw.stops)) stops.set(id, { id, name, lat, lon });
  const shapes = new Map<string, Shape>();
  for (const [id, s] of Object.entries(raw.shapes)) shapes.set(id, makeShape(id, s.info, s.xy, s.stops, s.freq));
  return { stops, shapes };
}

export function makeShape(id: string, info: [string, string, string, string], xy: number[], stops: [number, string, number][], freq: [string, number, number, number][]): Shape {
  const n = xy.length / 2;
  const x = new Float64Array(n), y = new Float64Array(n), d = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = xy[2 * i];
    y[i] = xy[2 * i + 1];
    if (i) d[i] = d[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  }
  return { id, servico: info[0], routeId: info[1], dir: info[2], headsign: info[3], x, y, d, stops: stops.map(([seq, sid, dist]) => ({ seq, id: sid, dist })), freq };
}

/** Pontos do traçado com distância ao longo dele (pontos_no_shape do script oficial). */
export function stopsOnShape(seq: [number, string][], stops: Map<string, Stop>, s: Shape): [number, string, number][] {
  const out: [number, string, number][] = [];
  let prev: number | null = null;
  for (const [n, sid] of [...seq].sort((a, b) => a[0] - b[0])) {
    const st = stops.get(sid);
    if (!st) continue;
    const [dist, off] = project(toX(st.lon), toY(st.lat), s, prev, -50, 6000);
    if (off > 80) continue;
    if (prev !== null && dist <= prev) continue;
    out.push([n, sid, Math.round(dist * 10) / 10]);
    prev = dist;
  }
  return out;
}

export interface Rec {
  /** datetime do veículo, epoch s */ t: number;
  /** minuto de recebimento no servidor, epoch s */ m: number;
  lat: number;
  lon: number;
  shape: string;
  servico: string;
  sentido: string;
  modo: string;
  vel: number | null;
}

/** Lê um arquivo de GPS minuto a minuto. Descarta relógio errado e registro antigo (mesmo filtro do script oficial). */
export async function* readGpsMinutes(path: string): AsyncGenerator<{ m: number; recs: (Rec & { v: string })[] }> {
  for await (const line of openLines(path)) {
    if (!line) continue;
    let obj: { minuto_utc: string; registros: Record<string, unknown>[] };
    try { obj = JSON.parse(line); } catch { break; }
    const m = ts(obj.minuto_utc);
    const recs: (Rec & { v: string })[] = [];
    for (const r of obj.registros) {
      if (r.latitude == null || !r.datetime) continue;
      const t = ts(String(r.datetime));
      if (!(t >= m - 600 && t <= m + 120)) continue;
      recs.push({ v: String(r.id_veiculo), t, m, lat: Number(r.latitude), lon: Number(r.longitude), shape: String(r.shape_id ?? "") || "", servico: String(r.servico ?? "") || "", sentido: String(r.sentido ?? "") || "", modo: String(r.modo ?? "") || "", vel: r.velocidade == null ? null : Number(r.velocidade) });
    }
    yield { m, recs };
  }
}

/** Todos os registros por veículo, ordenados por datetime e sem horário repetido. */
export async function loadGps(paths: string | string[]): Promise<Map<string, Rec[]>> {
  const by = new Map<string, Rec[]>();
  for (const p of Array.isArray(paths) ? paths : [paths]) {
    for await (const { recs } of readGpsMinutes(p)) {
      for (const { v, ...r } of recs) {
        let a = by.get(v);
        if (!a) by.set(v, (a = []));
        a.push(r);
      }
    }
  }
  for (const [v, a] of by) by.set(v, sortDedupe(a));
  return by;
}

export function sortDedupe(a: Rec[]): Rec[] {
  a.sort((p, q) => p.t - q.t || p.m - q.m);
  const out: Rec[] = [];
  for (const r of a) if (!out.length || out[out.length - 1].t !== r.t) out.push(r);
  return out;
}

/** Regra do desafio: disponível em T se observado antes de T e recebido em minuto anterior a T. */
export const availableAt = (r: { t: number; m: number }, T: number) => r.t < T && r.m < T;

export interface TrackPt { t: number; m: number; dist: number; off: number; lat: number; lon: number; vel: number | null }
export interface Run { v: string; shape: string; servico: string; sentido: string; modo: string; pts: TrackPt[] }

/** Separa os registros de um veículo em trechos seguidos com o mesmo shape_id e projeta cada um no traçado. */
export function trackVehicle(v: string, recs: Rec[], gtfs: Gtfs): Run[] {
  const runs: Run[] = [];
  let i = 0;
  while (i < recs.length) {
    let j = i;
    const sid = recs[i].shape;
    while (j < recs.length && recs[j].shape === sid) j++;
    const shp = sid ? gtfs.shapes.get(sid) : undefined;
    const valid = shp && shp.stops.length >= 2;
    const pts: TrackPt[] = [];
    let prev: number | null = null;
    for (let k = i; k < j; k++) {
      const r = recs[k];
      let dist = -1, off = -1;
      if (valid) {
        [dist, off] = project(toX(r.lon), toY(r.lat), shp, prev);
        if (off <= 60) prev = dist;
      }
      pts.push({ t: r.t, m: r.m, dist, off, lat: r.lat, lon: r.lon, vel: r.vel });
    }
    const last = recs[j - 1];
    runs.push({ v, shape: valid ? sid : "", servico: last.servico || shp?.servico || "", sentido: last.sentido, modo: last.modo, pts });
    i = j;
  }
  return runs;
}

/** Lê as trilhas projetadas geradas por build-cache.ts (uma linha por trecho). */
export async function* readTracks(path: string): AsyncGenerator<Run> {
  for await (const line of openLines(path)) {
    if (!line) continue;
    const o = JSON.parse(line) as Omit<Run, "pts"> & { pts: [number, number, number, number, number, number, number | null][] };
    yield { ...o, pts: o.pts.map(([t, m, dist, off, lat, lon, vel]) => ({ t, m, dist, off, lat, lon, vel })) };
  }
}

export interface Arrival { v: string; servico: string; shape: string; seq: number; stop: string; t: number }

/** Chegadas observadas de um trecho (mesmo algoritmo de CHEGADAS.md). */
export function arrivalsOfRun(run: Run, gtfs: Gtfs): Arrival[] {
  const shp = gtfs.shapes.get(run.shape);
  if (!shp || run.pts.length < 2) return [];
  const st = shp.stops;
  const out: Arrival[] = [];
  let seen = new Set<number>();
  let prev: number | null = null, pt: number | null = null, pd = 0;
  for (const p of run.pts) {
    if (p.off > 60 || p.off < 0) { pt = null; continue; }
    if (prev !== null && p.dist < prev - 400) { seen = new Set(); pt = null; }
    if (pt !== null && p.t - pt > 0 && p.t - pt <= 90 && p.dist - pd > 0 && p.dist - pd <= 1500) {
      for (let q = 0; q < st.length; q++) {
        if (st[q].dist > pd && st[q].dist <= p.dist && !seen.has(q)) {
          seen.add(q);
          const f = (st[q].dist - pd) / (p.dist - pd);
          out.push({ v: run.v, servico: run.servico, shape: run.shape, seq: st[q].seq, stop: st[q].id, t: pt + f * (p.t - pt) });
        }
      }
    }
    prev = p.dist; pt = p.t; pd = p.dist;
  }
  return out;
}
