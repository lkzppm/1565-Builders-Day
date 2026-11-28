import type { Layer, PickingInfo } from "@deck.gl/core";
import type { Swarm } from "@/lib/swarm/types";
import type { MapFrame } from "../frame";

/**
 * The deck.gl layers that draw the agents and their messages. Called on every frame the map
 * draws. Every layer id starts with "swarm-".
 */
export function swarmLayers(_swarm: Swarm, _frame: MapFrame): Layer[] {
  // Placeholder until the swarm lands.
  return [];
}

/** The tooltip for a picked object of a "swarm-" layer, or null. */
export function swarmTooltip(
  _info: PickingInfo,
): { text: string; style?: Record<string, string> } | null {
  return null;
}
