// The one shape the map and the agent tools read. Every data source (the SMTR live feeds today,
// the hackathon dataset when it arrives) is normalized to this in its own adapter.

export type VehicleMode = "onibus" | "brt" | "metro";

export type Vehicle = {
  id: string;
  mode: VehicleMode;
  /** SMTR's internal route key (e.g. O0849AAA0A), not the number painted on the bus. */
  routeId: string | null;
  /** The number people know the line by (e.g. "474"), from the static GTFS; null if unknown. */
  line: string | null;
  /** The line's terminals (e.g. "Jacaré - Copacabana"). */
  lineName: string | null;
  /** GTFS direction_id (0 or 1), when the source reports it. */
  direction: number | null;
  lng: number;
  lat: number;
  speedKmh: number;
  /**
   * Where speedKmh comes from: "track" is distance over time between this fix and an earlier one
   * (lib/traffic/track-speed.ts); "instant" is what the GPS reported at the fix, which is 0 at
   * every stop and red light. Absent on estimates.
   */
  speedFrom?: "track" | "instant";
  /** Degrees clockwise from north, when the source reports it. */
  bearing: number | null;
  /** Unix seconds of the GPS fix. */
  timestamp: number;
  /**
   * True when the position is not a GPS fix but an estimate (metro trains, placed from the
   * timetable). The UI must say so, and estimates never enter the congestion grid or the analysis.
   */
  estimated?: boolean;
};

/** One square of the congestion grid: every vehicle seen inside it, averaged. */
export type TrafficCell = {
  lng: number;
  lat: number;
  vehicles: number;
  avgSpeedKmh: number;
  /** Share of the cell's vehicles moving under SLOW_KMH, 0 to 1. */
  slowShare: number;
};

export type TrafficSnapshot = {
  /** "replay-smtr": a past day of real SMTR GPS replayed on the wall clock (lib/traffic/replay.ts). */
  source: "smtr-gtfs-rt" | "replay-smtr";
  /** Unix seconds. */
  fetchedAt: number;
  vehicles: Vehicle[];
  cells: TrafficCell[];
  /**
   * Present only on a replay: the real instant of the frame being shown (Unix seconds) and the
   * day it was recorded, in pt-BR (e.g. "sábado, 21/11/2026"). The UI must say it is a simulation.
   */
  simulated?: { at: number; label: string };
};

export const SLOW_KMH = 10;
export const FREE_KMH = 25;

export type SpeedBand = "slow" | "medium" | "free";

export function speedBand(kmh: number): SpeedBand {
  if (kmh < SLOW_KMH) return "slow";
  return kmh < FREE_KMH ? "medium" : "free";
}
