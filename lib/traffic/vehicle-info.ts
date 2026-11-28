// What the vehicle panel (components/map/vehicle-panel.tsx) says about one vehicle, derived from
// the reading only. Pure, so the wording and the arithmetic are tested without a map.

import { forEachTrain, type MetroLine, metroLine } from "./metro";
import type { TrafficSnapshot, Vehicle, VehicleMode } from "./types";
import { speedBand } from "./types";

export const MODE_LABEL: Record<VehicleMode, string> = {
  onibus: "Ônibus",
  brt: "BRT",
  metro: "Metrô",
};

/** Under this a GPS speed is noise around zero: the vehicle is standing. */
const STOPPED_KMH = 1;

/** The speed band in one word, for the line next to the number. */
export function bandWord(kmh: number): string {
  if (kmh < STOPPED_KMH) return "parado";
  const band = speedBand(kmh);
  return band === "slow" ? "lento" : band === "medium" ? "moderado" : "fluindo";
}

/** The line as people say it, and its terminals: metro ids (L1) and names are spelled out. */
export function lineTitle(vehicle: Vehicle): { title: string | null; terminals: string | null } {
  if (vehicle.mode === "metro" && vehicle.line) {
    const name = metroLine(vehicle.line)?.name ?? vehicle.lineName;
    return {
      title: `Linha ${vehicle.line.replace(/^L/, "")}`,
      terminals: name?.split(" · ")[1] ?? null,
    };
  }
  return { title: vehicle.line, terminals: vehicle.lineName };
}

/** "GPS há 18 s", "GPS há 3 min": how old the fix is at `nowSeconds`. */
export function freshnessText(timestamp: number, nowSeconds: number): string {
  const age = Math.max(0, Math.round(nowSeconds - timestamp));
  if (age < 60) return `GPS há ${age} s`;
  if (age < 3600) return `GPS há ${Math.floor(age / 60)} min`;
  return `GPS há ${Math.floor(age / 3600)} h`;
}

/** The vehicles of the same line (and mode) in the reading, and their average speed. */
export function lineSummary(
  snapshot: TrafficSnapshot | null,
  vehicle: Vehicle,
): { count: number; avgKmh: number } | null {
  if (!snapshot || !vehicle.line) return null;
  let count = 0;
  let sum = 0;
  for (const other of snapshot.vehicles) {
    if (other.mode !== vehicle.mode || other.line !== vehicle.line) continue;
    count++;
    sum += other.speedKmh;
  }
  return count === 0 ? null : { count, avgKmh: Math.round(sum / count) };
}

export type SpeedSample = { t: number; kmh: number };

/** Appends a reading's speed unless that fix is already there (same timestamp); keeps the last `max`. */
export function pushSample(history: SpeedSample[], sample: SpeedSample, max = 20): SpeedSample[] {
  if (history.some((entry) => entry.t === sample.t)) return history;
  const next = [...history, sample];
  return next.length > max ? next.slice(next.length - max) : next;
}

/** An SVG polyline's points for `samples` in a `width` x `height` box; 0 km/h at the bottom. */
export function sparkPoints(samples: SpeedSample[], width: number, height: number): string {
  if (samples.length === 0) return "";
  const top = Math.max(10, ...samples.map((s) => s.kmh));
  const step = samples.length > 1 ? width / (samples.length - 1) : 0;
  return samples
    .map((s, i) => {
      const x = samples.length > 1 ? i * step : width / 2;
      const y = height - (s.kmh / top) * height;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export type TrainEstimate = {
  /** The terminal it is heading to. */
  heading: string;
  /** The next station on its trip, or the one it is standing at. */
  station: string | null;
  atStation: boolean;
};

const TRAIN_ID = /^(L[124])-([IV])(\d+)$/;

/**
 * Where an estimated metro train is heading and its next station, recomputed from the same
 * timetable model that placed it (lib/traffic/metro.ts) at the reading's time. Null when the id is
 * not a train's or the train is not running at that time.
 */
export function trainEstimate(vehicle: Vehicle): TrainEstimate | null {
  const match = TRAIN_ID.exec(vehicle.id);
  if (!vehicle.estimated || !match) return null;
  const line = metroLine(match[1]);
  if (!line) return null;
  const direction = match[2] === "I" ? 0 : 1;
  const trip = Number(match[3]);
  let found: { line: MetroLine; meters: number; kmh: number } | null = null;
  forEachTrain(vehicle.timestamp * 1000, (l, d, t, meters, kmh) => {
    if (l.id === line.id && d === direction && t === trip) found = { line: l, meters, kmh };
  });
  const stations = line.stations;
  const last = stations.length - 1;
  const heading = direction === 0 ? stations[last].name : stations[0].name;
  if (!found) return { heading, station: null, atStation: false };
  const { meters, kmh } = found as { meters: number; kmh: number };
  // Stations in the order this trip meets them, as meters from where it left (as tripProgress).
  const order = direction === 0 ? stations : [...stations].reverse();
  const offset = (k: number) =>
    direction === 0 ? stations[k].at - stations[0].at : stations[last].at - stations[last - k].at;
  for (let k = 0; k <= last; k++) {
    const at = offset(k);
    if (kmh === 0 && Math.abs(at - meters) < 1) {
      return { heading, station: order[k].name, atStation: true };
    }
    if (at > meters + 0.5) return { heading, station: order[k].name, atStation: false };
  }
  return { heading, station: order[last].name, atStation: true };
}
