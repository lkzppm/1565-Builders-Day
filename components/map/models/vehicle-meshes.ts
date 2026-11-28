import type { VehicleMode } from "@/lib/traffic/types";
import { box, type MapMesh } from "./mesh-kit";

/**
 * Real sizes in meters, [width, length, height]. The metro mesh is ONE car: a train is several
 * cars placed along the track by the map.
 */
export const VEHICLE_SIZE: Record<VehicleMode, readonly [number, number, number]> = {
  onibus: [2.6, 12, 3.2],
  brt: [2.6, 23, 3.3],
  metro: [3.1, 22, 3.7],
};

const cache = new Map<VehicleMode, MapMesh>();

/** The mesh of one vehicle, in mesh-kit model space (forward is +Y, wheels on z = 0). */
export function vehicleMesh(mode: VehicleMode): MapMesh {
  let mesh = cache.get(mode);
  if (!mesh) {
    // Placeholder until the real models land: a box of the right size.
    const [width, length, height] = VEHICLE_SIZE[mode];
    mesh = box([width, length, height], { at: [0, 0, height / 2] });
    cache.set(mode, mesh);
  }
  return mesh;
}
