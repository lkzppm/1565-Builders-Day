// The Prefeitura screen's shared vocabulary: what is picked on the map, and which side panel is
// open. The dashboard (dashboard.tsx) holds both and hands them to the map, the inspector at the
// left and the dock at the right.

/**
 * What the operator picked. A vehicle (a bus, a BRT or an estimated train, by its `Vehicle.id`) or
 * an agent of the swarm (by its `SwarmAgent.id`). The helper agent riding a vehicle is not picked
 * on its own: picking it picks the vehicle, and the vehicle's panel shows the agents above it.
 */
export type Selection = { kind: "vehicle"; id: string } | { kind: "agent"; id: string };

/** The side panels behind the bubble buttons. */
export const PANELS = ["relatorios", "analista"] as const;
export type PanelId = (typeof PANELS)[number];

/** Which side panel is open, and whether it covers the map (full screen) or sits beside it. */
export type DockState = { open: PanelId | null; full: boolean };

export const DOCK_CLOSED: DockState = { open: null, full: false };

/**
 * Width of a side panel beside the map plus the gap at the screen's edge, in rem. The map keeps
 * what it focuses clear of it. Mirrors --panel-width and --panel-gap in styles/painel-shell.css.
 */
export const PANEL_REM = 28;

/** From this width up a panel sits beside the map; below it, a panel is a full-screen sheet. */
export const WIDE_QUERY = "(min-width: 60rem)";
