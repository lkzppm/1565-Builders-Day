// "Perto de você": the lines that pass within 150 m of the passenger and, for each direction, when
// its next tracked vehicle should get there. Computed in the browser; the position never leaves it.

import { toLngLat, toX, toY } from "@/lib/geo/path";
import type { BusLinePath } from "@/lib/traffic/bus-lines";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { liveOf, METODO_ETA, nextArrival } from "./live";
import { closest, network } from "./network";
import type { Chegada, Place } from "./types";

export const NEARBY_METERS = 150;

export type NearbyData = {
  snapshot: TrafficSnapshot | null;
  previous: TrafficSnapshot | null;
  busLines: BusLinePath[] | null;
};

/** One entry per line and direction with a vehicle on the way, soonest first. */
export function nearby(place: Place, now: number, data: NearbyData): Chegada[] {
  if (!data.busLines || !data.snapshot) return [];
  const net = network(data.busLines);
  const live = liveOf(net, data);
  const out: Chegada[] = [];
  for (const pass of closest(net, toX(place.lng), toY(place.lat), NEARBY_METERS)) {
    const path = net.paths[pass.path];
    if (path.mode === "metro") continue;
    // A vehicle whose estimate says it has already gone by is not "next".
    const next = nextArrival(live, pass.path, pass.along, now, now);
    if (!next) continue;
    const [lng, lat] = toLngLat(pass.x, pass.y);
    out.push({
      linha: path.line,
      modo: path.mode,
      destino: path.toward,
      metros: Math.round(pass.dist),
      lng,
      lat,
      id_veiculo: next.vehicle.id,
      feita_em: now,
      chegada: Math.round(next.at),
      metodo: METODO_ETA,
    });
  }
  return out.sort((a, b) => a.chegada - b.chegada || a.metros - b.metros);
}
