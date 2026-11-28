// The static half of the light planner: every bus and BRT path as a directed path in meters, with
// a grid to find the paths that pass near a point. Built once per busLines array (it arrives once
// per session); planning on every reading only reads it.

import {
  lengthOf,
  measure,
  type PathGeom,
  pointAt,
  projectOnSegment,
  resample,
  toX,
  toY,
} from "@/lib/geo/path";
import { LANDMARKS } from "@/lib/search/landmarks";
import { normalize } from "@/lib/search/text";
import type { BusLinePath } from "@/lib/traffic/bus-lines";
import { METRO_LINES, type MetroLine, pointOnTrack } from "@/lib/traffic/metro";
import { NEIGHBORHOODS } from "@/lib/traffic/places";

/** Transfers are searched on samples this far apart. */
export const SAMPLE_METERS = 100;
const CELL_METERS = 250;
/** Two directions whose ends are this close share a terminal. */
const TERMINAL_METERS = 300;

/** One direction of one line, in travel order. */
export type Directed = PathGeom & {
  /** "474:0": the line and which of its stored paths. Stable while the data file is. */
  key: string;
  line: string;
  mode: "onibus" | "brt" | "metro";
  /** The line's terminals, "Jacaré - Copacabana". */
  name: string;
  /** The terminal this direction heads to, when it can be told. */
  toward: string | null;
  samples: { x: Float64Array; y: Float64Array; along: Float64Array };
  /**
   * The line's other direction when it ends where this one starts: a vehicle finishing it is the
   * next to leave this one's first terminal.
   */
  before: number | null;
  /** For the metro: its line, and the station names in travel order (the samples are the stations). */
  metro: { line: MetroLine; names: string[] } | null;
};

export type Network = {
  paths: Directed[];
  /** Segments by grid cell, as path index * 65536 + segment index. */
  cells: Map<number, number[]>;
};

export const cellKey = (cx: number, cy: number) => cx * 65_536 + cy;
export const cellOf = (meters: number, size = CELL_METERS) => Math.floor(meters / size);

/** A place where a path passes near a point: the closest spot of one pass. */
export type Pass = { path: number; along: number; dist: number; x: number; y: number };

/**
 * Every pass of every path within `radius` of a point, by path. A path that comes near twice
 * (out and back on the same avenue, a loop) gives one pass each time.
 */
export function near(net: Network, x: number, y: number, radius: number): Map<number, Pass[]> {
  const hits = new Map<number, { segment: number; hit: Pass }[]>();
  const cx2 = cellOf(x + radius);
  const cy2 = cellOf(y + radius);
  for (let cx = cellOf(x - radius); cx <= cx2; cx++)
    for (let cy = cellOf(y - radius); cy <= cy2; cy++)
      for (const id of net.cells.get(cellKey(cx, cy)) ?? []) {
        const p = Math.floor(id / 65_536);
        const segment = id % 65_536;
        const hit = projectOnSegment(net.paths[p], segment, x, y);
        if (hit.dist > radius) continue;
        const list = hits.get(p);
        const item = {
          segment,
          hit: { path: p, along: hit.along, dist: hit.dist, x: hit.x, y: hit.y },
        };
        if (list) list.push(item);
        else hits.set(p, [item]);
      }
  const out = new Map<number, Pass[]>();
  for (const [p, list] of hits) {
    list.sort((a, b) => a.segment - b.segment);
    const passes: Pass[] = [];
    let last = -2;
    for (const { segment, hit } of list) {
      const current = passes[passes.length - 1];
      // Consecutive segments are one pass; a gap means the path left the circle and came back.
      if (current && segment - last <= 1) {
        if (hit.dist < current.dist) passes[passes.length - 1] = hit;
      } else passes.push(hit);
      last = segment;
    }
    out.set(p, passes);
  }
  return out;
}

/** The closest pass of each path within `radius`. */
export function closest(net: Network, x: number, y: number, radius: number): Pass[] {
  return [...near(net, x, y, radius).values()].map((passes) =>
    passes.reduce((a, b) => (b.dist < a.dist ? b : a)),
  );
}

// --- Which way a path heads ---------------------------------------------------------------------

let gazetteer: Map<string, { x: number; y: number }> | null = null;

const terminalKey = (name: string) =>
  normalize(name.replace(/\(.*?\)/g, "")).replace(/^(terminal|estacao|brt) /, "");

function placeOf(name: string) {
  if (!gazetteer) {
    const known = new Map<string, { x: number; y: number }>();
    const add = (label: string, lng: number, lat: number) => {
      const key = terminalKey(label);
      if (!known.has(key)) known.set(key, { x: toX(lng), y: toY(lat) });
    };
    for (const place of NEIGHBORHOODS) add(place.name, place.lng, place.lat);
    for (const place of LANDMARKS) add(place.name, place.lng, place.lat);
    const point = [0, 0, 0];
    for (const line of METRO_LINES)
      for (const station of line.stations) {
        pointOnTrack(line, station.at, point);
        add(station.name, point[0], point[1]);
        add(station.name.split(" / ")[0], point[0], point[1]);
      }
    gazetteer = known;
  }
  return gazetteer.get(terminalKey(name)) ?? null;
}

/**
 * The terminal a path heads to, from the line's "A - B" name, when the path's last point is
 * clearly nearer one of them. The data file does not say which stored path is which direction.
 */
export function towardOf(name: string, path: Pick<PathGeom, "x" | "y">): string | null {
  const ends = name.split(/\s+-\s+/);
  if (ends.length !== 2) return null;
  const last = path.x.length - 1;
  const toEnd = (p: { x: number; y: number }) => Math.hypot(p.x - path.x[last], p.y - path.y[last]);
  const toStart = (p: { x: number; y: number }) => Math.hypot(p.x - path.x[0], p.y - path.y[0]);
  const a = placeOf(ends[0]);
  const b = placeOf(ends[1]);
  if (a && b) {
    if (toEnd(a) < 0.5 * toEnd(b)) return ends[0];
    if (toEnd(b) < 0.5 * toEnd(a)) return ends[1];
    return null;
  }
  const known = a ?? b;
  if (!known) return null;
  const [here, there] = a ? ends : [ends[1], ends[0]];
  if (toEnd(known) < 2500 && toStart(known) > 2 * toEnd(known)) return here;
  if (toStart(known) < 2500 && toEnd(known) > 2 * toStart(known)) return there;
  return null;
}

// --- Building -----------------------------------------------------------------------------------

const networks = new WeakMap<BusLinePath[], Network>();
let builds = 0;
/** How many networks were built: the tests check that readings reuse one. */
export const networkBuildCount = () => builds;

export function network(busLines: BusLinePath[]): Network {
  const cached = networks.get(busLines);
  if (cached) return cached;
  builds++;
  const index = new Map<string, number>();
  const paths: Directed[] = [];
  for (const { line, path } of busLines) {
    if (path.length < 2) continue;
    const n = index.get(line.line) ?? 0;
    index.set(line.line, n + 1);
    const geom = measure(path);
    paths.push({
      ...geom,
      key: `${line.line}:${n}`,
      line: line.line,
      mode: line.mode,
      name: line.name,
      toward: towardOf(line.name, geom),
      samples: resample(geom, SAMPLE_METERS),
      before: null,
      metro: null,
    });
  }
  // A two-way line with one direction told heads the other way on its other path.
  const byLine = new Map<string, number[]>();
  paths.forEach((path, p) => {
    byLine.set(path.line, [...(byLine.get(path.line) ?? []), p]);
  });
  for (const [i, j] of byLine.values()) {
    if (j === undefined) continue;
    const meets = (a: Directed, b: Directed) =>
      Math.hypot(a.x[a.x.length - 1] - b.x[0], a.y[a.y.length - 1] - b.y[0]) < TERMINAL_METERS;
    if (meets(paths[i], paths[j])) paths[j].before = i;
    if (meets(paths[j], paths[i])) paths[i].before = j;
  }
  for (const indexes of byLine.values()) {
    const pair = indexes.map((p) => paths[p]);
    const ends = pair[0].name.split(/\s+-\s+/);
    if (pair.length !== 2 || ends.length !== 2) continue;
    const [a, b] = pair;
    const other = (end: string) => (end === ends[0] ? ends[1] : ends[0]);
    if (a.toward && !b.toward) b.toward = other(a.toward);
    else if (b.toward && !a.toward) a.toward = other(b.toward);
  }
  const cells = new Map<number, number[]>();
  paths.forEach((path, p) => {
    for (let i = 0; i + 1 < path.x.length; i++) {
      const cx2 = cellOf(Math.max(path.x[i], path.x[i + 1]));
      const cy2 = cellOf(Math.max(path.y[i], path.y[i + 1]));
      for (let cx = cellOf(Math.min(path.x[i], path.x[i + 1])); cx <= cx2; cx++)
        for (let cy = cellOf(Math.min(path.y[i], path.y[i + 1])); cy <= cy2; cy++) {
          const key = cellKey(cx, cy);
          const bucket = cells.get(key);
          if (bucket) bucket.push(p * 65_536 + i);
          else cells.set(key, [p * 65_536 + i]);
        }
    }
  });
  // The metro goes last, outside the grid: it is boarded only at its stations (stationsNear).
  paths.push(...metroPaths());
  const built = { paths, cells };
  networks.set(busLines, built);
  return built;
}

/** "Uruguai / Tijuca" -> "Uruguai": the station as a rider names it. */
export const stationName = (name: string) => name.split(" / ")[0];

/** Both directions of every metro line, the stations as samples. */
function metroPaths(): Directed[] {
  return METRO_LINES.flatMap((line) =>
    ([0, 1] as const).map((direction) => {
      const track = line.path.map(([lng, lat]) => [lng, lat] as [number, number]);
      const geom = measure(direction === 0 ? track : track.reverse());
      const total = lengthOf(geom);
      const stations = direction === 0 ? line.stations : [...line.stations].reverse();
      const along = Float64Array.from(stations, (station) =>
        direction === 0 ? station.at : total - station.at,
      );
      const x = new Float64Array(along.length);
      const y = new Float64Array(along.length);
      along.forEach((meters, k) => {
        const point = pointAt(geom, meters);
        x[k] = point.x;
        y[k] = point.y;
      });
      const names = stations.map((station) => stationName(station.name));
      return {
        ...geom,
        key: `${line.id}:${direction}`,
        line: line.id,
        mode: "metro" as const,
        name: line.name,
        toward: names[names.length - 1],
        samples: { x, y, along },
        before: null,
        metro: { line, names },
      };
    }),
  );
}

/** Every station within `radius` of a point, as passes of the metro paths whose line `runs`. */
export function stationsNear(
  net: Network,
  x: number,
  y: number,
  radius: number,
  runs: (line: string) => boolean,
): Map<number, Pass[]> {
  const out = new Map<number, Pass[]>();
  net.paths.forEach((path, p) => {
    if (!path.metro || !runs(path.line)) return;
    const { samples } = path;
    for (let k = 0; k < samples.along.length; k++) {
      const dist = Math.hypot(samples.x[k] - x, samples.y[k] - y);
      if (dist > radius) continue;
      const pass = { path: p, along: samples.along[k], dist, x: samples.x[k], y: samples.y[k] };
      out.set(p, [...(out.get(p) ?? []), pass]);
    }
  });
  return out;
}

/** The name of the station `along` meters into a metro path. */
export function stationAt(path: Directed, along: number): string {
  const { samples, metro } = path;
  let best = 0;
  for (let k = 1; k < samples.along.length; k++)
    if (Math.abs(samples.along[k] - along) < Math.abs(samples.along[best] - along)) best = k;
  return metro?.names[best] ?? "";
}
