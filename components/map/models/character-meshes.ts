import type { SwarmLevel } from "@/lib/swarm/types";
import { box, type MapMesh } from "./mesh-kit";

const cache = new Map<SwarmLevel, MapMesh>();

/**
 * The character that stands for an agent of this level, in mesh-kit model space: one unit tall,
 * feet on z = 0, looking down +Y. The layer scales it.
 */
export function characterMesh(level: SwarmLevel): MapMesh {
  let mesh = cache.get(level);
  if (!mesh) {
    // Placeholder until the real characters land.
    mesh = box([0.5, 0.5, 1], { at: [0, 0, 0.5] });
    cache.set(level, mesh);
  }
  return mesh;
}
