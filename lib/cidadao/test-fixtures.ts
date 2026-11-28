// Hand-built lines and readings for the planner tests, in meters east and north of a point in
// Rio's north zone (far enough from every real terminal name that nothing is geocoded).

import { M_PER_DEG_LAT, M_PER_DEG_LNG } from "@/lib/geo/path";
import type { BusLine, BusLinePath } from "@/lib/traffic/bus-lines";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import type { Place } from "./types";

export const NOW = 1_795_880_000;
const LNG0 = -43.3;
const LAT0 = -22.9;

export const at = (x: number, y: number): [number, number] => [
  LNG0 + x / M_PER_DEG_LNG,
  LAT0 + y / M_PER_DEG_LAT,
];

export const place = (x: number, y: number, label = "Destino"): Place => {
  const [lng, lat] = at(x, y);
  return { lng, lat, label, source: "map", at: NOW };
};

/** A line with one path per list of [x, y] points, each in travel order. */
export function line(number: string, ...paths: [number, number][][]): BusLinePath[] {
  const entry: BusLine = {
    line: number,
    name: "Alfa - Beta",
    mode: "onibus",
    paths: paths.map((points) => points.map(([x, y]) => at(x, y))),
  };
  return entry.paths.map((path) => ({ line: entry, path }));
}

export function vehicle(
  id: string,
  lineNumber: string,
  x: number,
  y: number,
  extra: Partial<Vehicle> = {},
): Vehicle {
  const [lng, lat] = at(x, y);
  return {
    id,
    mode: "onibus",
    routeId: null,
    line: lineNumber,
    lineName: "Alfa - Beta",
    direction: 0,
    lng,
    lat,
    speedKmh: 20,
    bearing: 90,
    timestamp: NOW,
    ...extra,
  };
}

export const reading = (vehicles: Vehicle[], fetchedAt = NOW): TrafficSnapshot => ({
  source: "smtr-gtfs-rt",
  fetchedAt,
  vehicles,
  cells: [],
});

/** Line 100 runs east along y = 0 from x = 0 to 6000 m (path 0), and back (path 1). */
export const EAST: [number, number][] = [
  [0, 0],
  [3000, 0],
  [6000, 0],
];
export const WEST: [number, number][] = [...EAST].reverse();
