"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MapLegend } from "@/components/map/map-legend";
import { useSwarm } from "@/components/map/swarm/use-swarm";
import { TrafficMap } from "@/components/map/traffic-map";
import { useTraffic } from "@/components/map/use-traffic";
import type { MapHighlight } from "@/lib/agent/events";
import { cityProblems, type Problem } from "@/lib/painel/problems";
import { applyLlmReading } from "@/lib/swarm/llm-reading";
import { indexSwarm } from "@/lib/swarm/tree";
import type { MapSpotlight } from "@/lib/traffic/view";
import { PanelDock } from "./dock/panel-dock";
import { Inspector } from "./inspector/inspector";
import { LlmSwitch, useLlmEnabled } from "./llm-switch";
import { CityPulse } from "./reports/city-pulse";
import { ProblemTour } from "./ronda/problem-tour";
import { useDecisions } from "./ronda/use-decisions";
import { useTour } from "./ronda/use-tour";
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
import { SwarmLlmContext, useSwarmLlm, useSwarmLlmContext } from "./use-swarm-llm";

const subscribeWide = (listener: () => void) => {
  const query = matchMedia(WIDE_QUERY);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

/**
 * The Prefeitura screen: the live map edge to edge with floating controls, like the Civil screen.
 * Picking an agent or a vehicle opens the inspector at the left, and the strip's "Críticos" opens
 * the tour of critical problems in the same place (one at a time); the swarm's reports and the
 * analyst's chat wait behind two bubble buttons and open as side panels at the right, beside the
 * map or full screen. This component only holds what the pieces share and places them.
 */
function DashboardScreen() {
  const { snapshot, status } = useTraffic();
  const rules = useSwarm(snapshot);
  // The model's reading of the lines and regions, laid over the rule tree by agent id: the map,
  // the inspector, the reports and "Agora no Rio" all see the same tree.
  const reading = useSwarmLlmContext()?.reading ?? null;
  const swarm = useMemo(() => (rules ? applyLlmReading(rules, reading) : null), [rules, reading]);
  const [highlights, setHighlights] = useState<MapHighlight[]>([]);
  const agent = useAgent(setHighlights);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [dock, setDock] = useState<DockState>(DOCK_CLOSED);
  const [touring, setTouring] = useState(false);
  const problems = useMemo(() => cityProblems(swarm, snapshot), [swarm, snapshot]);
  const tour = useTour(problems, touring);
  const { decisions, decide } = useDecisions();
  const problemsButton = useRef<HTMLButtonElement>(null);
  const wide = useSyncExternalStore(
    subscribeWide,
    () => matchMedia(WIDE_QUERY).matches,
    () => true,
  );
  const demo = useDemo(agent.play);
  // One thing at the left at a time: picking a vehicle or an agent closes the tour.
  const select = (next: Selection | null) => {
    setSelection(next);
    if (next) setTouring(false);
  };
  useDeepLink(select, setDock, setTouring);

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

  const shown = touring ? tour.current : null;
  const spotlight = useMemo<MapSpotlight | null>(
    () =>
      shown
        ? {
            id: shown.id,
            agent: shown.id,
            pins: shown.places.map(({ lng, lat, label }) => ({ lng, lat, label })),
            frame: shown.frame,
          }
        : null,
    [shown],
  );

  const openTour = () => {
    setSelection(null);
    setTouring(true);
  };
  const closeTour = () => {
    const active = document.activeElement;
    if (!active || active === document.body || active.closest(".ronda")) {
      problemsButton.current?.focus({ preventScroll: true });
    }
    setTouring(false);
  };
  const inspect = (problem: Problem) => {
    // Focus leaves the closing card, so the inspector takes it as it opens.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    select({ kind: "agent", id: problem.id });
  };
  const ask = (problem: Problem) => {
    setDock({ open: "analista", full: false });
    if (!agent.running) agent.ask(problem.question);
  };

  return (
    <div
      className="dashboard"
      data-panel={dock.open ?? undefined}
      data-panel-full={dock.open && dock.full ? "" : undefined}
      data-inspecting={picked || touring ? "" : undefined}
    >
      <TrafficMap
        chrome="floating"
        snapshot={snapshot}
        highlights={highlights}
        initialSection="cidade"
        swarm={swarm}
        selected={picked?.kind === "vehicle" ? picked.id : null}
        onSelect={(id) => select(id ? { kind: "vehicle", id } : null)}
        selectedAgent={lit}
        onSelectAgent={(id) => select({ kind: "agent", id })}
        insetRight={beside ? PANEL_REM : 0}
        spotlight={spotlight}
        sectionsAddon={<LlmSwitch />}
      >
        <CityPulse
          swarm={swarm}
          snapshot={snapshot}
          status={status}
          onOpenReports={() => setDock({ open: "relatorios", full: false })}
          onOpenProblems={openTour}
          problemsRef={problemsButton}
        />
        <MapLegend snapshot={snapshot} status={status} />
        <Inspector selection={picked} swarm={swarm} snapshot={snapshot} onSelect={select} />
        <ProblemTour
          open={touring}
          slides={tour.slides}
          page={tour.page}
          onPageChange={tour.setPage}
          lost={tour.lost}
          tick={swarm?.tick ?? snapshot?.fetchedAt ?? null}
          onClose={closeTour}
          onInspect={inspect}
          onAsk={ask}
          decisions={decisions}
          onDecide={(problem, decision) => decide(problem.id, problem.title, decision)}
        />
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
          select(next);
        }}
      />
    </div>
  );
}

/** The screen, with the model's reading of the swarm shared with every panel under it. */
export function Dashboard() {
  // Null until the stored choice is read: nothing asks the model before that.
  const llm = useSwarmLlm(useLlmEnabled() === true);
  return (
    <SwarmLlmContext value={llm}>
      <DashboardScreen />
    </SwarmLlmContext>
  );
}

/**
 * Opens the screen in a given state from the address, read once on the first mount:
 * ?painel=relatorios|analista (with ?cheio=1 for full screen), ?agente=<agent id> and
 * ?veiculo=<vehicle id>, or ?ronda=1 for the tour of critical problems ("Agora no Rio"). A link
 * into a view, for the demo and for checking each state.
 */
function useDeepLink(
  setSelection: (next: Selection | null) => void,
  setDock: (next: DockState) => void,
  setTouring: (next: boolean) => void,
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
    else if (query.get("ronda") === "1") setTouring(true);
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
