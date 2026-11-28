import type { Swarm } from "@/lib/swarm/types";
import type { DockState, PanelId } from "../selection";

/** A bubble press: it closes its own panel, or opens it in place of the other one. */
export function pressBubble(state: DockState, panel: PanelId): DockState {
  if (state.open === panel) return { open: null, full: false };
  return { open: panel, full: state.full };
}

/** Escape inside the panel: full screen steps back beside the map first, then the panel closes. */
export function escapeDock(state: DockState): DockState {
  if (state.open && state.full) return { ...state, full: false };
  return { open: null, full: false };
}

/** The agents above the vehicle level that are critical in this reading. */
export function criticalCount(swarm: Swarm | null) {
  if (!swarm) return 0;
  return swarm.agents.filter((agent) => agent.level !== "veiculo" && agent.state === "critico")
    .length;
}

export const PANEL_NAMES: Record<PanelId, { short: string; title: string }> = {
  relatorios: { short: "Relatórios", title: "Relatórios do enxame" },
  analista: { short: "Analista", title: "Analista de mobilidade" },
};
