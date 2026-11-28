"use client";

import {
  Drawer,
  DrawerBackdrop,
  DrawerContent,
  DrawerHandle,
  DrawerTitle,
} from "@ui-sdk/react/drawer";
import { useState } from "react";
import type { MapHighlight } from "@/lib/agent/events";
import { type Agent, AgentPanel, agentState } from "./agent-panel";
import type { AnalystPlace } from "./analyst-place";

// The peek: the handle, the title and the agent's state stay above the bottom edge.
const PEEK = "7rem";
const FULL = 0.86;

/**
 * Below 60rem the analyst is a bottom sheet that never closes: folded, it is a peek bar over the
 * map that still shows the agent's state; open, it covers most of the screen. At the peek the map
 * stays usable (modalAbove), like the sheet of results over a map app. It starts folded on every
 * visit, whatever the window on a wide screen last saved: on a phone the map comes first.
 */
export function AnalystSheet({
  agent,
  onHighlights,
  demo,
}: {
  agent: Agent;
  onHighlights: (highlights: MapHighlight[]) => void;
  /** The wide window's place: the sheet takes the same props and has no use for them. */
  place: AnalystPlace;
  setPlace: (next: AnalystPlace) => void;
  demo: boolean;
}) {
  const state = agentState(agent);
  const [folded, fold] = useState(true);
  return (
    <Drawer
      open
      dismissible={false}
      snapPoints={[PEEK, FULL]}
      snapPoint={folded ? PEEK : FULL}
      onSnapPointChange={(next) => fold(next === PEEK)}
      modalAbove={PEEK}
      // Escape and a swipe down past the peek cannot close it; they fold it instead.
      onDismissAttempt={() => fold(true)}
    >
      <DrawerBackdrop className="analyst-sheet-backdrop" />
      <DrawerContent className="analyst-sheet" aria-label="Analista de mobilidade">
        <DrawerHandle
          className="analyst-sheet-handle"
          aria-label={folded ? "Abrir o analista" : "Recolher o analista"}
        />
        <div className="analyst-sheet-head">
          <DrawerTitle className="analyst-sheet-title">Analista de mobilidade</DrawerTitle>
          <p className="analyst-state" data-tone={state.tone} role="status">
            <span className="analyst-state-dot" aria-hidden="true" />
            {state.label}
            {state.decisions ? <span> · {state.decisions}</span> : null}
            {demo ? <span className="analyst-demo">dados de demonstração</span> : null}
          </p>
        </div>
        <AgentPanel agent={agent} onHighlights={onHighlights} />
      </DrawerContent>
    </Drawer>
  );
}
