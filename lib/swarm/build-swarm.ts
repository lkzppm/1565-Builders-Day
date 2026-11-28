import type { TrafficSnapshot } from "@/lib/traffic/types";
import type { Swarm } from "./types";

/**
 * The agent tree for one GPS reading: who is awake, what each reports to its superior. Pure, so
 * the same reading always gives the same tree. `previous` is the reading before it, for anything
 * that needs two fixes (a vehicle that has not moved).
 */
export function buildSwarm(
  snapshot: TrafficSnapshot,
  _previous: TrafficSnapshot | null = null,
): Swarm {
  // Placeholder until the swarm lands.
  return { tick: snapshot.fetchedAt, agents: [], messages: [] };
}
