"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { MapLegend } from "@/components/map/map-legend";
import { useSwarm } from "@/components/map/swarm/use-swarm";
import { TrafficMap } from "@/components/map/traffic-map";
import { useTraffic } from "@/components/map/use-traffic";
import type { MapHighlight } from "@/lib/agent/events";
import { indexSwarm } from "@/lib/swarm/tree";
import { PanelDock } from "./dock/panel-dock";
import { Inspector } from "./inspector/inspector";
import { CityPulse } from "./reports/city-pulse";
import {
  DOCK_CLOSED,
  type DockState,
  PANEL_REM,
  PANELS,
  type PanelId,
  type Selection,
  WIDE_QUERY,
} from "./selection";
import { useAgent } from "./use-agent";

const subscribeWide = (listener: () => void) => {
  const query = matchMedia(WIDE_QUERY);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

/**
 * The Prefeitura screen: the live map edge to edge with floating controls, like the Civil screen.
 * Picking an agent or a vehicle opens the inspector at the left; the swarm's reports and the
 * analyst's chat wait behind two bubble buttons and open as side panels at the right, beside the
 * map or full screen. This component only holds what the pieces share and places them.
 */
export function Dashboard() {
  const { snapshot, status } = useTraffic();
  const swarm = useSwarm(snapshot);
  const [highlights, setHighlights] = useState<MapHighlight[]>([]);
  const agent = useAgent(setHighlights);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [dock, setDock] = useState<DockState>(DOCK_CLOSED);
  const wide = useSyncExternalStore(
    subscribeWide,
    () => matchMedia(WIDE_QUERY).matches,
    () => true,
  );
  const demo = useDemo(agent.play);
  useDeepLink(setSelection, setDock);

  const index = swarm ? indexSwarm(swarm) : null;

  // A helper agent rides its vehicle: picking either one is picking the vehicle, whose panel
  // shows the agents above it. Resolved here, on every reading, so a link that names the helper
  // (or a pick made before the swarm arrived) lands on the vehicle too.
  const riding = selection?.kind === "agent" ? index?.byId.get(selection.id)?.vehicleId : null;
  const picked: Selection | null = riding ? { kind: "vehicle", id: riding } : selection;

  // Picked from a panel that covers the map: the panel steps beside it so the map shows the pick.
  const reveal = () => setDock((current) => (current.full ? { ...current, full: false } : current));

  // The branch the map lights: the picked agent's, or the one above the picked vehicle.
  const lit =
    picked?.kind === "agent"
      ? picked.id
      : picked
        ? (index?.byVehicle.get(picked.id)?.id ?? null)
        : null;

  const beside = wide && dock.open !== null && !dock.full;

  return (
    <div
      className="dashboard"
      data-panel={dock.open ?? undefined}
      data-panel-full={dock.open && dock.full ? "" : undefined}
      data-inspecting={picked ? "" : undefined}
    >
      <TrafficMap
        chrome="floating"
        snapshot={snapshot}
        highlights={highlights}
        initialSection="cidade"
        swarm={swarm}
        selected={picked?.kind === "vehicle" ? picked.id : null}
        onSelect={(id) => setSelection(id ? { kind: "vehicle", id } : null)}
        selectedAgent={lit}
        onSelectAgent={(id) => setSelection({ kind: "agent", id })}
        insetRight={beside ? PANEL_REM : 0}
      >
        <CityPulse
          swarm={swarm}
          snapshot={snapshot}
          status={status}
          onOpenReports={() => setDock({ open: "relatorios", full: false })}
        />
        <MapLegend snapshot={snapshot} status={status} />
        <Inspector selection={picked} swarm={swarm} snapshot={snapshot} onSelect={setSelection} />
      </TrafficMap>
      <PanelDock
        state={dock}
        onStateChange={setDock}
        swarm={swarm}
        snapshot={snapshot}
        status={status}
        agent={agent}
        demo={demo}
        onHighlights={(next) => {
          reveal();
          setHighlights(next);
        }}
        onSelect={(next) => {
          reveal();
          setSelection(next);
        }}
      />
    </div>
  );
}

/**
 * Opens the screen in a given state from the address, read once on the first mount:
 * ?painel=relatorios|analista (with ?cheio=1 for full screen), ?agente=<agent id> and
 * ?veiculo=<vehicle id>. A link into a view, for the demo and for checking each state.
 */
function useDeepLink(
  setSelection: (next: Selection | null) => void,
  setDock: (next: DockState) => void,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once, on the first mount.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const panel = query.get("painel");
    if (PANELS.includes(panel as PanelId)) {
      setDock({ open: panel as PanelId, full: query.get("cheio") === "1" });
    }
    const agentId = query.get("agente");
    const vehicleId = query.get("veiculo");
    if (agentId) setSelection({ kind: "agent", id: agentId });
    else if (vehicleId) setSelection({ kind: "vehicle", id: vehicleId });
  }, []);
}

/**
 * ?demo=1 (or 0, 12, longo) fills the analyst with recorded agent output, to design and test it
 * without an API key. Development only: in a production build the branch and the fixture are gone.
 */
function useDemo(play: ReturnType<typeof useAgent>["play"]) {
  const [demo, setDemo] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: plays once, on the first mount.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const asked = new URLSearchParams(window.location.search).get("demo");
    if (!asked) return;
    let live = true;
    import("./demo-fixture").then(({ DEMO_VARIANTS, demoTurns }) => {
      if (!live) return;
      const variant = DEMO_VARIANTS.find((item) => item === asked) ?? "1";
      for (const turn of demoTurns(variant)) play(turn.question, turn.events);
      setDemo(true);
    });
    return () => {
      live = false;
    };
  }, []);
  return demo;
}
