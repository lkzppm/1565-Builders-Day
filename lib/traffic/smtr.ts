import GtfsRealtime from "gtfs-realtime-bindings";
import routes from "./routes.json";
import type { Vehicle, VehicleMode } from "./types";

// route id -> [line number, terminals]
const ROUTES: Record<string, string[]> = routes;

// SMTR's keyless GTFS-Realtime VehiclePositions feeds (tagged beta in the catalog). The organizers'
// brief says the API description carries no license term and asks for the citation in
// smtr-attribution.ts.
// Measured on 2026-11-28: ~1,500 buses and ~180 BRT vehicles, speed in m/s, fixes up to a few
// minutes old. Catalog rate limit: 5 requests/s and 60/min, so callers go through the cache in
// app/api/traffic. The browser can't call these directly (no CORS).
type SmtrMode = Exclude<VehicleMode, "metro">;

export const SMTR_FEEDS: Record<SmtrMode, string> = {
  onibus: "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions",
  brt: "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions",
};

// The municipality's bounding box: drops fixes at 0,0 and buses parked in other cities.
const RIO = { west: -43.8, east: -43.09, south: -23.09, north: -22.74 };
const MAX_AGE_SECONDS = 10 * 60;

export function decodeVehiclePositions(
  bytes: Uint8Array,
  mode: VehicleMode,
  nowSeconds: number,
): Vehicle[] {
  const feed = GtfsRealtime.transit_realtime.FeedMessage.decode(bytes);
  const vehicles: Vehicle[] = [];
  for (const entity of feed.entity) {
    const position = entity.vehicle?.position;
    if (!position) continue;
    const { longitude: lng, latitude: lat } = position;
    if (lng < RIO.west || lng > RIO.east || lat < RIO.south || lat > RIO.north) continue;
    const timestamp = Number(entity.vehicle?.timestamp ?? feed.header.timestamp ?? 0);
    if (nowSeconds - timestamp > MAX_AGE_SECONDS) continue;
    const routeId = entity.vehicle?.trip?.routeId ?? null;
    const route = routeId ? ROUTES[routeId] : undefined;
    vehicles.push({
      id: entity.vehicle?.vehicle?.id ?? entity.id,
      mode,
      routeId,
      line: route?.[0] ?? null,
      lineName: route?.[1] ?? null,
      direction: entity.vehicle?.trip?.directionId ?? null,
      lng,
      lat,
      speedKmh: Math.round((position.speed ?? 0) * 3.6 * 10) / 10,
      bearing: position.bearing ?? null,
      timestamp,
    });
  }
  return vehicles;
}

export async function fetchSmtrVehicles(nowSeconds: number): Promise<Vehicle[]> {
  const feeds = await Promise.all(
    (Object.entries(SMTR_FEEDS) as [SmtrMode, string][]).map(async ([mode, url]) => {
      const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) throw new Error(`SMTR ${mode} feed answered ${response.status}`);
      return decodeVehiclePositions(new Uint8Array(await response.arrayBuffer()), mode, nowSeconds);
    }),
  );
  return feeds.flat();
}
