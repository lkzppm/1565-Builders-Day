import geometry from "./metro-lines.json";
import type { Vehicle } from "./types";

// MetrôRio publishes no open real-time feed (web search on 2026-11-28: nothing on data.rio,
// dados.gov.br or dados.mobilidade.rio, whose GTFS covers buses and BRT only). So trains are
// placed from the published operating hours and typical headways along the real track: an
// estimate, never a GPS fix. Every train carries estimated: true, the UI says so where it shows
// one, and trains are merged on the client only, so they never reach the congestion grid,
// /api/traffic or the analyst's tools.
//
// Sources, consulted 2026-11-28:
// - Hours, Monday to Saturday 05:00 to 24:00: MetrôRio's weekend notices as reported in 2026,
//   https://diariodotransporte.com.br/2026/07/25/metrorio-tem-alteracoes-no-atendimento-deste-fim-de-semana-25-e-26/
//   and https://onibusetransporte.com/2024/04/13/metrorio-divulga-horarios-de-funcionamento-para-o-fim-de-semana/
//   Sundays and holidays 07:00 to 23:00 is MetrôRio's usual timetable, not re-checked today, and
//   holidays are not modeled (they run as their weekday).
// - Headway about 5 minutes on lines 1 and 2:
//   https://www.penaestrada.blog.br/como-usar-o-metro-no-rio-de-janeiro/ (undated guide); the
//   concession caps it at 10 minutes (https://espacodopovo.com.br/metro-rio-forro-teto-central-intervalos-irregulares/).
// - Line 4: 6 min 30 s off peak (https://diariodotransporte.com.br/2017/03/24/linhas-1-e-4-do-metro-do-rio-de-janeiro-terao-ligacao-direta/)
//   and about 15.5 minutes from Jardim Oceânico to General Osório
//   (https://www.terra.com.br/noticias/infograficos/metro-rio/trajeto-01.htm), which sets its speed.
// - Track and stations: OpenStreetMap contributors (ODbL), scripts/build-metro.mjs.
// Assumed, not published: 25 s at every station, one average speed between stations for lines 1
// and 2, six cars per train, and every train running the whole line in both directions.

export type MetroLineId = "L1" | "L2" | "L4";

export type MetroStation = {
  name: string /** Meters along the track from its first point. */;
  at: number;
};

export type MetroLine = {
  id: MetroLineId;
  /** pt-BR, as the citizen search lists it. */
  name: string;
  headwaySeconds: number;
  /** Average between stations, stops excluded. */
  runKmh: number;
  cars: number;
  /** lng, lat pairs along the track, first terminal to last. */
  path: readonly (readonly [number, number])[];
  /** Meters from the first point to each point of the path. */
  along: Float64Array;
  stations: MetroStation[];
  /** Terminal to terminal, stops included. */
  tripSeconds: number;
};

export const DWELL_SECONDS = 25;
export const CAR_LENGTH_METERS = 22;
/** Car length plus the gangway: where one car's center sits behind the next. */
export const CAR_PITCH_METERS = 22.6;

const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((22.9 * Math.PI) / 180);

const SPECS: {
  id: MetroLineId;
  name: string;
  headwayMinutes: number;
  runKmh?: number;
  tripMinutes?: number;
}[] = [
  { id: "L1", name: "Metrô Linha 1 · Uruguai – General Osório", headwayMinutes: 5, runKmh: 40 },
  { id: "L2", name: "Metrô Linha 2 · Pavuna – Botafogo", headwayMinutes: 5, runKmh: 42 },
  {
    id: "L4",
    name: "Metrô Linha 4 · Jardim Oceânico – General Osório",
    headwayMinutes: 6.5,
    tripMinutes: 15.5,
  },
];

const GEOMETRY = geometry as Record<
  MetroLineId,
  { path: [number, number][]; stations: [string, number][] }
>;

export const METRO_LINES: readonly MetroLine[] = SPECS.map((spec) => {
  const { path, stations } = GEOMETRY[spec.id];
  const along = new Float64Array(path.length);
  for (let i = 1; i < path.length; i++) {
    along[i] =
      along[i - 1] +
      Math.hypot(
        (path[i][0] - path[i - 1][0]) * M_PER_DEG_LNG,
        (path[i][1] - path[i - 1][1]) * M_PER_DEG_LAT,
      );
  }
  const stops = stations.map(([name, at]) => ({ name, at }));
  const span = stops[stops.length - 1].at - stops[0].at;
  const dwells = (stops.length - 2) * DWELL_SECONDS;
  const runKmh = spec.runKmh ?? (span / ((spec.tripMinutes ?? 30) * 60 - dwells)) * 3.6;
  return {
    id: spec.id,
    name: spec.name,
    headwaySeconds: spec.headwayMinutes * 60,
    runKmh,
    cars: 6,
    path,
    along,
    stations: stops,
    tripSeconds: span / (runKmh / 3.6) + dwells,
  };
});

/** [open, close] in seconds after local midnight, by weekday (0 = Sunday). */
function serviceHours(weekday: number): [number, number] {
  return weekday === 0 ? [7 * 3600, 23 * 3600] : [5 * 3600, 24 * 3600];
}

// Rio has kept UTC-3 all year since 2019 (no daylight saving).
const RIO_OFFSET_SECONDS = -3 * 3600;

/**
 * Meters travelled from the departure terminal, and the speed, `elapsed` seconds into a trip:
 * constant speed between stations, a stop at each one.
 */
export function tripProgress(line: MetroLine, direction: 0 | 1, elapsed: number) {
  const speed = line.runKmh / 3.6;
  const { stations } = line;
  const last = stations.length - 1;
  // Station k of this trip, counted from where it started, as meters from that terminal.
  const offset = (k: number) =>
    direction === 0 ? stations[k].at - stations[0].at : stations[last].at - stations[last - k].at;
  let clock = 0;
  for (let k = 0; k < last; k++) {
    const gap = offset(k + 1) - offset(k);
    const run = gap / speed;
    if (elapsed <= clock + run)
      return { meters: offset(k) + (elapsed - clock) * speed, kmh: line.runKmh };
    clock += run;
    if (k + 1 < last) {
      if (elapsed <= clock + DWELL_SECONDS) return { meters: offset(k + 1), kmh: 0 };
      clock += DWELL_SECONDS;
    }
  }
  return { meters: offset(last), kmh: 0 };
}

/** Meters along the track (from its first point) of a train `meters` into its trip. */
export function trackPosition(line: MetroLine, direction: 0 | 1, meters: number) {
  return direction === 0
    ? line.stations[0].at + meters
    : line.stations[line.stations.length - 1].at - meters;
}

/**
 * Writes lng, lat and the track's compass bearing at `meters` along the track into out[at..at+2].
 * Past either end it carries on along the end segment, so a train's tail can stand beyond the
 * terminal's point.
 */
export function pointOnTrack(
  line: MetroLine,
  meters: number,
  out: Float64Array | number[],
  at = 0,
) {
  const { path, along } = line;
  let low = 0;
  let high = path.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (along[mid] <= meters) low = mid;
    else high = mid;
  }
  const a = path[low];
  const b = path[high];
  const length = along[high] - along[low] || 1;
  const t = (meters - along[low]) / length;
  out[at] = a[0] + (b[0] - a[0]) * t;
  out[at + 1] = a[1] + (b[1] - a[1]) * t;
  const east = (b[0] - a[0]) * M_PER_DEG_LNG;
  const north = (b[1] - a[1]) * M_PER_DEG_LAT;
  out[at + 2] = ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

/**
 * Every train running at `timeMs` (Unix milliseconds): `visit` gets its line, direction (0 from
 * the first station of the line, 1 back), trip number of its service day, meters into the trip and
 * speed. No allocation per train, so the map can call it on every frame.
 */
export function forEachTrain(
  timeMs: number,
  visit: (line: MetroLine, direction: 0 | 1, trip: number, meters: number, kmh: number) => void,
) {
  const local = timeMs / 1000 + RIO_OFFSET_SECONDS;
  const day = Math.floor(local / 86_400);
  const clock = local - day * 86_400;
  // Trips that left before midnight are still running just after it.
  for (const back of [1, 0]) {
    const weekday = (((day - back + 4) % 7) + 7) % 7; // 1970-01-01 was a Thursday
    const [open, close] = serviceHours(weekday);
    const sinceOpen = clock + back * 86_400 - open;
    if (sinceOpen < 0) continue;
    for (const line of METRO_LINES) {
      const lastTrip = Math.floor((close - open) / line.headwaySeconds);
      const first = Math.max(0, Math.ceil((sinceOpen - line.tripSeconds) / line.headwaySeconds));
      const last = Math.min(lastTrip, Math.floor(sinceOpen / line.headwaySeconds));
      for (let trip = first; trip <= last; trip++) {
        const elapsed = sinceOpen - trip * line.headwaySeconds;
        for (const direction of [0, 1] as const) {
          const { meters, kmh } = tripProgress(line, direction, elapsed);
          visit(line, direction, trip, meters, kmh);
        }
      }
    }
  }
}

/** A stable id for one trip: the same train keeps it from terminal to terminal. */
export const trainId = (line: MetroLineId, direction: 0 | 1, trip: number) =>
  `${line}-${direction === 0 ? "I" : "V"}${trip}`;

/** Every train at `timeMs` as a Vehicle, placed at its center. A pure function of time. */
export function metroTrains(timeMs: number): Vehicle[] {
  const trains: Vehicle[] = [];
  const point = [0, 0, 0];
  forEachTrain(timeMs, (line, direction, trip, meters, kmh) => {
    pointOnTrack(line, trackPosition(line, direction, meters), point);
    trains.push({
      id: trainId(line.id, direction, trip),
      mode: "metro",
      routeId: null,
      line: line.id,
      lineName: line.name,
      direction,
      lng: point[0],
      lat: point[1],
      speedKmh: Math.round(kmh),
      bearing: Math.round((point[2] + (direction === 0 ? 0 : 180)) % 360),
      timestamp: Math.floor(timeMs / 1000),
      estimated: true,
    });
  });
  return trains;
}

export const metroLine = (id: string) => METRO_LINES.find((line) => line.id === id);
