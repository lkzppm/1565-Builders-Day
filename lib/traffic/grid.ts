import { SLOW_KMH, type TrafficCell, type Vehicle } from "./types";

const METERS_PER_DEGREE_LAT = 111_320;
// Rio sits near 22.9° S; one cosine for the whole city keeps the cells square enough.
const METERS_PER_DEGREE_LNG = METERS_PER_DEGREE_LAT * Math.cos((22.9 * Math.PI) / 180);

/** Buckets vehicles into square cells and averages their speed: bus GPS as a traffic probe. */
export function aggregateCells(vehicles: Vehicle[], cellMeters = 400): TrafficCell[] {
  const dLat = cellMeters / METERS_PER_DEGREE_LAT;
  const dLng = cellMeters / METERS_PER_DEGREE_LNG;
  const buckets = new Map<string, { x: number; y: number; n: number; sum: number; slow: number }>();
  for (const vehicle of vehicles) {
    const x = Math.floor(vehicle.lng / dLng);
    const y = Math.floor(vehicle.lat / dLat);
    const key = `${x}:${y}`;
    const bucket = buckets.get(key) ?? { x, y, n: 0, sum: 0, slow: 0 };
    bucket.n += 1;
    bucket.sum += vehicle.speedKmh;
    if (vehicle.speedKmh < SLOW_KMH) bucket.slow += 1;
    buckets.set(key, bucket);
  }
  return [...buckets.values()].map((bucket) => ({
    lng: (bucket.x + 0.5) * dLng,
    lat: (bucket.y + 0.5) * dLat,
    vehicles: bucket.n,
    avgSpeedKmh: Math.round((bucket.sum / bucket.n) * 10) / 10,
    slowShare: Math.round((bucket.slow / bucket.n) * 100) / 100,
  }));
}
