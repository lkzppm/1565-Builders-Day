import { supabaseConfigured, supabaseSelect } from "@/lib/supabase";
import { aggregateCells } from "./grid";
import routes from "./routes.json";
import type { TrafficSnapshot, Vehicle } from "./types";

// Server only. A past Saturday of real SMTR GPS (public.replay_frames, frames 20 s apart) played
// back on the wall clock, looping, for when the live feeds are down or the demo needs a busy hour.

export const REPLAY_FRAME_SECONDS = 20;
// Long enough for a table that was still loading to show its full length on the next read.
const RANGE_TTL_SECONDS = 10 * 60;
// One frame is ~3,000 tuples of jsonb: slower than the default select.
const FRAME_TIMEOUT_MS = 25_000;

// The frames carry the number painted on the bus, not SMTR's route key: index terminals by number.
// A number shared by several route keys keeps the first one.
const LINE_NAMES = new Map<string, string>();
for (const [line, name] of Object.values(routes as Record<string, string[]>)) {
  if (line && name && !LINE_NAMES.has(line)) LINE_NAMES.set(line, name);
}

/** The replay can't be served: Supabase isn't configured or the frames aren't loaded. */
export class ReplayUnavailable extends Error {}

const finite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/** Frame tuples [id, linha, lng, lat, kmh, rumo, idade_s] as vehicles seen at `nowSeconds`. */
export function replayVehicles(rows: unknown[][], nowSeconds: number): Vehicle[] {
  const vehicles: Vehicle[] = [];
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const [id, linha, lngValue, latValue, kmh, rumo, idade] = row;
    const lng = finite(lngValue);
    const lat = finite(latValue);
    if (id === null || id === undefined || id === "" || lng === null || lat === null) continue;
    const line = typeof linha === "string" && linha !== "" ? linha : null;
    vehicles.push({
      id: String(id),
      mode: "onibus",
      routeId: null,
      line,
      lineName: line ? (LINE_NAMES.get(line) ?? null) : null,
      direction: null,
      lng,
      lat,
      speedKmh: finite(kmh) ?? 0,
      // The recording measured speed by displacement between fixes, like track-speed.ts.
      speedFrom: "track",
      bearing: finite(rumo),
      // Same age as in the recording, relative to now: the map's staleness rules keep working.
      timestamp: nowSeconds - (finite(idade) ?? 0),
    });
  }
  return vehicles;
}

const LABEL = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** The recorded day in pt-BR, e.g. "sábado, 21/11/2026". */
export function replayLabel(t: number): string {
  return LABEL.format(new Date(t * 1000));
}

/** The frame on screen at `nowSeconds`: one per 20 s window, looping over the recording. */
export function replaySeq(nowSeconds: number, min: number, count: number): number {
  return min + (Math.floor(nowSeconds / REPLAY_FRAME_SECONDS) % count);
}

type Range = { min: number; count: number };
type Frame = { t: number; veiculos: unknown[][] };

let range: Promise<Range> | null = null;
let rangeAt = 0;

async function fetchRange(): Promise<Range> {
  const [last, first] = await Promise.all([
    supabaseSelect<{ seq: number }>("replay_frames?select=seq&order=seq.desc&limit=1"),
    supabaseSelect<{ seq: number }>("replay_frames?select=seq&order=seq.asc&limit=1"),
  ]);
  if (!last[0] || !first[0]) throw new ReplayUnavailable("replay_frames is empty");
  const min = Number(first[0].seq);
  return { min, count: Number(last[0].seq) - min + 1 };
}

function getRange(now: number): Promise<Range> {
  if (range && now - rangeAt < RANGE_TTL_SECONDS) return range;
  rangeAt = now;
  const request = fetchRange();
  range = request;
  // An empty table or a failed read is retried on the next request, not served for 10 minutes.
  request.catch(() => {
    if (range === request) range = null;
  });
  return request;
}

// The raw row of the frame on screen: one Supabase read per frame however many tabs poll. Mapped
// on every call so timestamps and fetchedAt follow the request's clock.
let frame: Promise<Frame> | null = null;
let frameSeq = -1;

function getFrame(seq: number): Promise<Frame> {
  if (frame && frameSeq === seq) return frame;
  frameSeq = seq;
  const request = supabaseSelect<Frame>(
    `replay_frames?seq=eq.${seq}&select=t,veiculos`,
    FRAME_TIMEOUT_MS,
  ).then((rows) => {
    const row = rows[0];
    if (!row || !Array.isArray(row.veiculos)) throw new ReplayUnavailable(`frame ${seq} missing`);
    return { t: Number(row.t), veiculos: row.veiculos };
  });
  frame = request;
  request.catch(() => {
    if (frame === request) frame = null;
  });
  return request;
}

export async function getReplaySnapshot(): Promise<TrafficSnapshot> {
  if (!supabaseConfigured()) throw new ReplayUnavailable("Supabase not configured");
  const now = Math.floor(Date.now() / 1000);
  const { min, count } = await getRange(now);
  const { t, veiculos } = await getFrame(replaySeq(now, min, count));
  const vehicles = replayVehicles(veiculos, now);
  return {
    source: "replay-smtr",
    fetchedAt: now,
    vehicles,
    cells: aggregateCells(vehicles),
    simulated: { at: t, label: replayLabel(t) },
  };
}
