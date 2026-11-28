// The live half: which tracked vehicle is on which directed path, how fast it is moving along
// it, and when it should reach a place further on. The estimate is "tracado-velocidade-v0":
// arrival = time of the GPS fix + meters along the path / speed. Never measured against reality:
// the screen calls it an estimate.

import { angleBetween, headingOf, lengthOf, project, toX, toY } from "@/lib/geo/path";
import { DWELL_SECONDS } from "@/lib/traffic/metro";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import type { Network } from "./network";

export const METODO_ETA = "tracado-velocidade-v0";
/** A vehicle farther than this from a path is not on it. */
export const ON_PATH_METERS = 60;
/** The path's heading where the vehicle is must be within this of its bearing. */
export const HEADING_TOLERANCE = 90;
/** Arrivals further out than this are not shown: the estimate means little by then. */
export const HORIZON_S = 30 * 60;
const MIN_KMH = 8;
const MAX_KMH = 40;
/** A fix this old says little about where the vehicle is now. */
const STALE_S = 600;

const clampMps = (kmh: number) => Math.min(MAX_KMH, Math.max(MIN_KMH, kmh)) / 3.6;

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** A vehicle on a directed path. */
export type Tracked = {
  id: string;
  lng: number;
  lat: number;
  /** Meters along the path. */
  along: number;
  /** Unix seconds of the fix. */
  at: number;
  /** Along the path: from the last two readings, else the feed's speed; 8 to 40 km/h. */
  mps: number;
};

export type Live = {
  net: Network;
  /** Median of every bus and BRT now, clamped, in m/s. */
  cityMps: number;
  byLine: Map<string, Vehicle[]>;
  previous: Map<string, Vehicle>;
  /** Filled on demand. */
  tracked: Map<number, Tracked[]>;
};

export type LiveData = { snapshot: TrafficSnapshot | null; previous: TrafficSnapshot | null };

const cache = new WeakMap<
  TrafficSnapshot,
  { net: Network; previous: TrafficSnapshot | null; live: Live }
>();

export function liveOf(net: Network, { snapshot, previous }: LiveData): Live {
  const known = snapshot ? cache.get(snapshot) : undefined;
  if (known && known.net === net && known.previous === previous) return known.live;
  const byLine = new Map<string, Vehicle[]>();
  const speeds: number[] = [];
  const now = snapshot?.fetchedAt ?? 0;
  for (const vehicle of snapshot?.vehicles ?? []) {
    // Metro trains in the reading are timetable estimates, not fixes.
    if (vehicle.estimated || vehicle.mode === "metro") continue;
    speeds.push(vehicle.speedKmh);
    if (!vehicle.line || vehicle.timestamp < now - STALE_S) continue;
    const list = byLine.get(vehicle.line);
    if (list) list.push(vehicle);
    else byLine.set(vehicle.line, [vehicle]);
  }
  const before = new Map<string, Vehicle>();
  for (const vehicle of previous?.vehicles ?? [])
    if (!vehicle.estimated) before.set(vehicle.id, vehicle);
  const live: Live = {
    net,
    cityMps: speeds.length ? clampMps(median(speeds)) : 15 / 3.6,
    byLine,
    previous: before,
    tracked: new Map(),
  };
  if (snapshot) cache.set(snapshot, { net, previous, live });
  return live;
}

/** The vehicles on a directed path, by meters along it. */
export function trackedOn(live: Live, p: number): Tracked[] {
  const known = live.tracked.get(p);
  if (known) return known;
  const path = live.net.paths[p];
  const out: Tracked[] = [];
  for (const vehicle of live.byLine.get(path.line) ?? []) {
    // Without a bearing the direction cannot be told: the stored paths do not carry it.
    if (vehicle.bearing === null) continue;
    const bearing = vehicle.bearing;
    const hit = project(
      path,
      toX(vehicle.lng),
      toY(vehicle.lat),
      (i) => angleBetween(headingOf(path, i), bearing) < HEADING_TOLERANCE,
    );
    if (!hit || hit.dist > ON_PATH_METERS) continue;
    let mps = clampMps(vehicle.speedKmh);
    const earlier = live.previous.get(vehicle.id);
    if (earlier && vehicle.timestamp - earlier.timestamp >= 5) {
      const back = project(path, toX(earlier.lng), toY(earlier.lat));
      const moved = back && back.dist <= ON_PATH_METERS ? hit.along - back.along : -1;
      if (moved >= 0) mps = clampMps((moved / (vehicle.timestamp - earlier.timestamp)) * 3.6);
    }
    out.push({
      id: vehicle.id,
      lng: vehicle.lng,
      lat: vehicle.lat,
      along: hit.along,
      at: vehicle.timestamp,
      mps,
    });
  }
  out.sort((a, b) => a.along - b.along);
  live.tracked.set(p, out);
  return out;
}

/** Riding speed on a path: the median of that direction's vehicles, else the line's, else the city's. */
export function rideMps(live: Live, p: number): number {
  const { metro } = live.net.paths[p];
  if (metro) return metro.line.runKmh / 3.6;
  const here = trackedOn(live, p);
  if (here.length) return median(here.map((v) => v.mps));
  const line = live.byLine.get(live.net.paths[p].line) ?? [];
  if (line.length) return clampMps(median(line.map((v) => v.speedKmh)));
  return live.cityMps;
}

/** Seconds riding a path between two places along it; the metro also stops at each station between. */
export function rideSeconds(live: Live, p: number, from: number, to: number): number {
  const seconds = (to - from) / rideMps(live, p);
  const path = live.net.paths[p];
  if (!path.metro) return seconds;
  let stops = 0;
  for (const along of path.samples.along) if (along > from + 1 && along < to - 1) stops++;
  return seconds + stops * DWELL_SECONDS;
}

export type Arrival = { vehicle: Tracked; at: number };

/**
 * The first tracked vehicle upstream of `along` that should reach it at or after `ready` (Unix
 * seconds), within HORIZON_S of `now`.
 */
export function nextArrival(
  live: Live,
  p: number,
  along: number,
  ready: number,
  now: number,
): Arrival | null {
  let best: Arrival | null = null;
  const path = live.net.paths[p];
  // Near the first terminal, the next vehicle is often still finishing the other direction.
  const before = path.before === null ? [] : trackedOn(live, path.before);
  const length = path.before === null ? 0 : lengthOf(live.net.paths[path.before]);
  const candidates = [
    ...before.map((vehicle) => ({ vehicle, behind: length - vehicle.along + along })),
    ...trackedOn(live, p)
      .filter((vehicle) => vehicle.along <= along)
      .map((vehicle) => ({ vehicle, behind: along - vehicle.along })),
  ];
  for (const { vehicle, behind } of candidates) {
    const at = vehicle.at + behind / vehicle.mps;
    if (at < ready || at > now + HORIZON_S) continue;
    if (!best || at < best.at) best = { vehicle, at };
  }
  return best;
}

/** Seconds between vehicles of a direction, from how many are on it now; null with none. */
export function intervalOf(live: Live, p: number): number | null {
  const count = trackedOn(live, p).length;
  if (!count) return null;
  return Math.round(
    live.net.paths[p].along[live.net.paths[p].along.length - 1] / rideMps(live, p) / count,
  );
}
