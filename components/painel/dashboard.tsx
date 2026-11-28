"use client";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { useEffect, useState, useSyncExternalStore } from "react";
import { SwarmPanel } from "@/components/map/swarm/swarm-panel";
import { useSwarm } from "@/components/map/swarm/use-swarm";
import { TrafficMap } from "@/components/map/traffic-map";
import { TrafficStats } from "@/components/map/traffic-stats";
import { useTraffic } from "@/components/map/use-traffic";
import { SiteAbout } from "@/components/ui/site-footer";
import type { MapHighlight } from "@/lib/agent/events";
import type { Swarm } from "@/lib/swarm/types";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { AlocacaoPanel } from "./alocacao-panel";
import { sideOf, useAnalystPlace } from "./analyst-place";
import { AnalystSheet } from "./analyst-sheet";
import { AnalystWindow } from "./analyst-window";
import { useAgent } from "./use-agent";

const WIDE = "(min-width: 60rem)";
const subscribeWide = (listener: () => void) => {
  const query = matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
const noop = () => () => {};

/** The folds of the city column; one open at a time. */
type Fold = "enxame" | "alocacao" | null;

/** The Prefeitura screen: the live map, the city column at one side, the analyst at the other. */
export function Dashboard() {
  const { snapshot, status } = useTraffic();
  const swarm = useSwarm(snapshot);
  const [highlights, setHighlights] = useState<MapHighlight[]>([]);
  const agent = useAgent(setHighlights);
  const [place, setPlace] = useAnalystPlace();
  // The analyst's frame depends on the screen and on what this browser saved, which the server
  // cannot know: it renders after hydration and arrives with a short fade.
  const mounted = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  const wide = useSyncExternalStore(
    subscribeWide,
    () => matchMedia(WIDE).matches,
    () => true,
  );
  const demo = useDemo(agent.play);
  // Which fold is open. The choice holds for the screen width it was made on: when the width
  // crosses WIDE it resets, the swarm open on a wide screen and every fold closed on a phone, so
  // the map stays visible.
  const [choice, setChoice] = useState<{ wide: boolean; fold: Fold } | null>(null);
  const fold: Fold = choice && choice.wide === wide ? choice.fold : wide ? "enxame" : null;
  const toggle = (which: Exclude<Fold, null>) => (open: boolean) =>
    setChoice({ wide, fold: open ? which : fold === which ? null : fold });
  const Frame = wide ? AnalystWindow : AnalystSheet;

  return (
    <div
      className="dashboard"
      // The city column takes the side the analyst is not on, so the two never overlap.
      data-analyst-side={mounted && wide ? sideOf(place.corner) : undefined}
    >
      <TrafficMap snapshot={snapshot} highlights={highlights} initialSection="cidade" swarm={swarm}>
        <TrafficStats snapshot={snapshot} status={status} />
        {/* Remounted when the width crosses WIDE, so the reset to the default does not animate. */}
        <SwarmSurface
          key={wide ? "enxame-wide" : "enxame-narrow"}
          swarm={swarm}
          open={fold === "enxame"}
          onOpenChange={toggle("enxame")}
        />
        <AlocacaoSurface
          key={wide ? "alocacao-wide" : "alocacao-narrow"}
          snapshot={snapshot}
          onHighlights={setHighlights}
          open={fold === "alocacao"}
          onOpenChange={toggle("alocacao")}
        />
        <SiteAbout />
      </TrafficMap>
      {mounted ? (
        <Frame
          agent={agent}
          onHighlights={setHighlights}
          place={place}
          setPlace={setPlace}
          demo={demo}
        />
      ) : null}
    </div>
  );
}

type FoldProps = { open: boolean; onOpenChange: (open: boolean) => void };

function SwarmSurface({ swarm, open, onOpenChange }: { swarm: Swarm | null } & FoldProps) {
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="traffic-panel material swarm-surface"
    >
      <CollapsibleTrigger className="swarm-trigger">
        <span>Enxame de agentes</span>
        <FoldChevron />
      </CollapsibleTrigger>
      <CollapsiblePanel className="swarm-body">
        <SwarmPanel swarm={swarm} />
      </CollapsiblePanel>
    </Collapsible>
  );
}

function AlocacaoSurface({
  snapshot,
  onHighlights,
  open,
  onOpenChange,
}: {
  snapshot: TrafficSnapshot | null;
  onHighlights: (highlights: MapHighlight[]) => void;
} & FoldProps) {
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="traffic-panel material swarm-surface alocacao-surface"
    >
      <CollapsibleTrigger className="swarm-trigger">
        <span>Alocação de recursos</span>
        <FoldChevron />
      </CollapsibleTrigger>
      <CollapsiblePanel className="swarm-body alocacao-body">
        <AlocacaoPanel snapshot={snapshot} onHighlights={onHighlights} />
      </CollapsiblePanel>
    </Collapsible>
  );
}

function FoldChevron() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="swarm-chevron">
      <path
        d="m4 6 4 4 4-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * ?demo=1 (or 0, 12, longo) fills the panel with recorded agent output, to design and test it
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
