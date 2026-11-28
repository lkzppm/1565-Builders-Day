// Gera os artefatos compactos em data/cache: GTFS enxuto e trilhas projetadas por veículo.
// Uso: node engine/build-cache.ts gtfs | tracks <gps> <saida.jsonl> | all
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadGps, loadGtfs, makeShape, openLines, parseCsvLine, stopsOnShape, toX, toY, trackVehicle, type Stop } from "./core.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = join(ROOT, "data/mobilidade");
export const CACHE = join(ROOT, "data/cache");
export const GTFS_CACHE = join(CACHE, "gtfs.json");
const GTFS_DIR = join(DATA, "referencias/gtfs");

async function* csv(name: string) {
  let head: string[] | null = null;
  for await (const raw of openLines(join(GTFS_DIR, name))) {
    if (!raw) continue;
    const cols = parseCsvLine(head ? raw : raw.replace(/^﻿/, ""));
    if (!head) { head = cols; continue; }
    const o: Record<string, string> = {};
    for (let i = 0; i < head.length; i++) o[head[i]] = cols[i] ?? "";
    yield o;
  }
}
const hms = (s: string) => { const [h, m, x] = s.split(":").map(Number); return h * 3600 + m * 60 + x; };

async function buildGtfs() {
  const stops = new Map<string, Stop>();
  for await (const r of csv("stops.txt")) stops.set(r.stop_id, { id: r.stop_id, name: r.stop_name, lat: +r.stop_lat, lon: +r.stop_lon });
  const tripOfShape = new Map<string, string>();
  const info = new Map<string, [string, string, string, string]>();
  const tripMeta = new Map<string, [string, string]>();
  for await (const r of csv("trips.txt")) {
    tripMeta.set(r.trip_id, [r.shape_id, r.service_id]);
    if (!tripOfShape.has(r.shape_id)) {
      tripOfShape.set(r.shape_id, r.trip_id);
      info.set(r.shape_id, [r.trip_short_name, r.route_id, r.direction_id, r.trip_headsign]);
    }
  }
  const target = new Map([...tripOfShape].map(([s, t]) => [t, s]));
  const seq = new Map<string, [number, string][]>();
  for await (const r of csv("stop_times.txt")) {
    const s = target.get(r.trip_id);
    if (!s) continue;
    let a = seq.get(s);
    if (!a) seq.set(s, (a = []));
    a.push([+r.stop_sequence, r.stop_id]);
  }
  const pts = new Map<string, [number, number, number][]>();
  for await (const r of csv("shapes.txt")) {
    let a = pts.get(r.shape_id);
    if (!a) pts.set(r.shape_id, (a = []));
    a.push([+r.shape_pt_sequence, +r.shape_pt_lat, +r.shape_pt_lon]);
  }
  const freq = new Map<string, [string, number, number, number][]>();
  for await (const r of csv("frequencies.txt")) {
    const tm = tripMeta.get(r.trip_id);
    if (!tm) continue;
    let a = freq.get(tm[0]);
    if (!a) freq.set(tm[0], (a = []));
    a.push([tm[1], hms(r.start_time), hms(r.end_time), +r.headway_secs]);
  }
  const outShapes: Record<string, unknown> = {};
  const used = new Set<string>();
  for (const [id, p] of pts) {
    const inf = info.get(id);
    if (!inf) continue;
    p.sort((a, b) => a[0] - b[0]);
    const xy: number[] = [];
    for (const q of p) xy.push(Math.round(toX(q[2]) * 10) / 10, Math.round(toY(q[1]) * 10) / 10);
    const shp = makeShape(id, inf, xy, [], []);
    const st = stopsOnShape(seq.get(id) ?? [], stops, shp);
    for (const s of st) used.add(s[1]);
    outShapes[id] = { info: inf, xy, stops: st, freq: freq.get(id) ?? [] };
  }
  const outStops: Record<string, [string, number, number]> = {};
  for (const id of used) { const s = stops.get(id)!; outStops[id] = [s.name, s.lat, s.lon]; }
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(GTFS_CACHE, JSON.stringify({ stops: outStops, shapes: outShapes }));
  console.log("gtfs:", Object.keys(outShapes).length, "traçados,", used.size, "pontos");
}

/** Uma linha por trecho: {v, shape, servico, sentido, modo, pts:[[t, m, dist, off, lat, lon, vel], ...]} */
async function buildTracks(gpsPath: string, outPath: string) {
  const gtfs = loadGtfs(GTFS_CACHE);
  const gps = await loadGps(gpsPath);
  mkdirSync(dirname(outPath), { recursive: true });
  const w = createWriteStream(outPath);
  let n = 0;
  for (const [v, recs] of gps) {
    for (const run of trackVehicle(v, recs, gtfs)) {
      const pts = run.pts.map((p) => [p.t, p.m, Math.round(p.dist * 10) / 10, Math.round(p.off * 10) / 10, +p.lat.toFixed(5), +p.lon.toFixed(5), p.vel]);
      if (!w.write(JSON.stringify({ ...run, pts }) + "\n")) await new Promise<void>((r) => w.once("drain", () => r()));
      n += pts.length;
    }
  }
  await new Promise<void>((r) => w.end(() => r()));
  console.log("tracks:", outPath, gps.size, "veículos,", n, "registros");
}

export const DATASETS: Record<string, string> = {
  "hist-2026-11-07": "historico/gps-2026-11-07.jsonl.xz",
  "hist-2026-11-14": "historico/gps-2026-11-14.jsonl.xz",
  "hist-2026-11-21": "historico/gps-2026-11-21.jsonl.xz",
  "principal-a": "caso-principal/gps-sabado-a.jsonl.xz",
  "principal-b": "caso-principal/gps-sabado-b.jsonl.xz",
  adicional: "caso-adicional/gps.jsonl.gz",
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === "gtfs") await buildGtfs();
  else if (cmd === "tracks") await buildTracks(a, b);
  else if (cmd === "all") {
    await buildGtfs();
    for (const [name, rel] of Object.entries(DATASETS)) await buildTracks(join(DATA, rel), join(CACHE, "tracks-" + name + ".jsonl"));
  } else console.log("uso: node engine/build-cache.ts gtfs | tracks <gps> <saida> | all");
}
