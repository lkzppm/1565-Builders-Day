"use client";

import { Drawer, DrawerBackdrop, DrawerContent } from "@ui-sdk/react/drawer";
import {
  AnimatePresence,
  type AnimationPlaybackControls,
  animate,
  motion,
  useReducedMotion,
} from "motion/react";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { TrafficStatus } from "@/components/map/use-traffic";
import type { MapHighlight } from "@/lib/agent/events";
import type { Swarm } from "@/lib/swarm/types";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { type Agent, AgentPanel } from "../agent-panel";
import { ReportsPanel } from "../reports/reports-panel";
import { type DockState, type PanelId, type Selection, WIDE_QUERY } from "../selection";
import { type BubbleRefs, DockBubbles, PanelHead, PanelStatus } from "./dock-parts";
import { criticalCount, escapeDock, pressBubble } from "./dock-state";

export type PanelDockProps = {
  /** Which side panel is open and whether it is full screen. Controlled by dashboard.tsx. */
  state: DockState;
  onStateChange: (next: DockState) => void;
  swarm: Swarm | null;
  snapshot: TrafficSnapshot | null;
  status: TrafficStatus;
  /** The analyst (use-agent.ts): its conversation, its decisions, ask and stop. */
  agent: Agent;
  /** True when the conversation is the development fixture (?demo=1). */
  demo: boolean;
  /** "Ver no mapa" on a decision: pins on the map. */
  onHighlights: (highlights: MapHighlight[]) => void;
  /** Pick an agent or a vehicle from a panel: the map goes to it and the inspector opens. */
  onSelect: (next: Selection) => void;
};

const subscribeWide = (listener: () => void) => {
  const query = matchMedia(WIDE_QUERY);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

// --ease-drawer, over the 280 ms the map's own controls take to step aside for the panel.
const DRAWER_EASE = [0.32, 0.72, 0, 1] as const;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const SLIDE = { duration: 0.28, ease: DRAWER_EASE };
const MORPH = { duration: 0.26, ease: DRAWER_EASE };
// Popups opened from inside the panel keep Escape for themselves.
const OWN_ESCAPE =
  "[data-slot=menu-content], [data-slot=popover-content], [data-slot=select-content], [data-slot=combobox-content]";

/**
 * The bubble buttons at the corner of the Prefeitura's map and the side panels they open: the
 * swarm's reports and the analyst's chat. From 60rem up a panel sits beside the map (not modal)
 * or covers it (full screen); below, it is a full-screen sheet.
 */
export function PanelDock({
  state,
  onStateChange,
  swarm,
  snapshot,
  status,
  agent,
  demo,
  onHighlights,
  onSelect,
}: PanelDockProps) {
  const wide = useSyncExternalStore(
    subscribeWide,
    () => matchMedia(WIDE_QUERY).matches,
    () => true,
  );
  const panelId = useId();
  const bubbles: BubbleRefs = useRef({});
  // Held here so the composer's draft survives closing and reopening the panel.
  const [draft, setDraft] = useState("");
  // The panel the sheet shows: the open one, or the one closing while it slides away.
  const [shown, setShown] = useState<PanelId>(state.open ?? "relatorios");
  if (state.open && state.open !== shown) setShown(state.open);

  const close = () => onStateChange({ open: null, full: false });
  const swap = (panel: PanelId) => onStateChange({ ...state, open: panel });

  const content = (panel: PanelId, full: boolean) =>
    panel === "relatorios" ? (
      <ReportsPanel
        swarm={swarm}
        snapshot={snapshot}
        status={status}
        full={full}
        onSelect={onSelect}
        onHighlights={onHighlights}
      />
    ) : (
      <AgentPanel
        agent={agent}
        onHighlights={onHighlights}
        layout={full ? "split" : "tabs"}
        draft={draft}
        onDraftChange={setDraft}
      />
    );

  const statusOf = (panel: PanelId) => (
    <PanelStatus panel={panel} agent={agent} demo={demo} snapshot={snapshot} status={status} />
  );

  return (
    <>
      <DockBubbles
        open={state.open}
        panelId={panelId}
        critical={criticalCount(swarm)}
        agent={agent}
        refs={bubbles}
        hidden={wide && state.open !== null && state.full}
        onPress={(panel) => onStateChange(pressBubble(state, panel))}
      />
      {wide ? (
        <SidePanel
          id={panelId}
          state={state}
          onStateChange={onStateChange}
          bubbles={bubbles}
          status={statusOf}
          content={content}
        />
      ) : (
        <Drawer
          open={state.open !== null}
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <DrawerBackdrop className="dock-sheet-backdrop" />
          <DrawerContent
            id={panelId}
            className="dock-sheet"
            initialFocus="content"
            finalFocus={() => bubbles.current[shown] ?? null}
          >
            <SheetHead panel={shown} status={statusOf(shown)} onSwap={swap} onClose={close} />
            <DockBody panel={shown}>{content(shown, false)}</DockBody>
          </DrawerContent>
        </Drawer>
      )}
    </>
  );
}

/**
 * The content's box under the header. Swapping panels cross-fades the content while the frame
 * stays: both views share one grid cell for the moment they overlap.
 */
function DockBody({ panel, children }: { panel: PanelId; children: ReactNode }) {
  const reduce = useReducedMotion() ?? false;
  return (
    <div className="dock-body">
      <AnimatePresence initial={false}>
        <motion.div
          key={panel}
          className="dock-view"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
          animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function SheetHead({
  panel,
  status,
  onSwap,
  onClose,
}: {
  panel: PanelId;
  status: ReactNode;
  onSwap: (panel: PanelId) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  return (
    <PanelHead
      sheet
      panel={panel}
      titleId={titleId}
      status={status}
      full={false}
      onSwap={onSwap}
      onClose={onClose}
    />
  );
}

/**
 * The panel beside the map, from 60rem up. It slides in from the right with the map's controls
 * and leaves the map usable; focus moves into it when it opens and back to its bubble when it
 * closes. Going full screen never animates a size: the surface takes its new box at once and a
 * clip-path grows from (or shrinks back to) the side panel's box, which shares the full screen's
 * top, right and bottom edges.
 */
function SidePanel({
  id,
  state,
  onStateChange,
  bubbles,
  status,
  content,
}: {
  id: string;
  state: DockState;
  onStateChange: (next: DockState) => void;
  bubbles: BubbleRefs;
  status: (panel: PanelId) => ReactNode;
  content: (panel: PanelId, full: boolean) => ReactNode;
}) {
  const reduce = useReducedMotion() ?? false;
  const frame = useRef<HTMLElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const morph = useRef<AnimationPlaybackControls | null>(null);
  const previous = useRef(state.open);
  const wasOpen = useRef(state.open !== null);

  // Leaving full screen keeps the full box until the clip has shrunk to the side panel's.
  const [shrinking, setShrinking] = useState(false);
  const [wasFull, setWasFull] = useState(state.full);
  if (wasFull !== state.full) {
    setWasFull(state.full);
    setShrinking(!state.full && !reduce && state.open !== null);
  }
  const covering = state.open !== null && (state.full || shrinking);

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when full screen toggles.
  useLayoutEffect(() => {
    const element = surface.current;
    morph.current?.stop();
    if (!element || !wasOpen.current) return;
    if (reduce) {
      morph.current = animate(element, { opacity: [0.4, 1] }, { duration: 0.16 });
      return;
    }
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const side = Math.min(27 * rem, window.innerWidth - 2 * rem);
    const radius = 1.25 * rem;
    const clipped = `inset(0px 0px 0px ${Math.max(0, element.offsetWidth - side)}px round ${radius}px)`;
    const whole = `inset(0px 0px 0px 0px round ${radius}px)`;
    const leaving = !state.full;
    const run = animate(
      element,
      { clipPath: leaving ? [whole, clipped] : [clipped, whole] },
      MORPH,
    );
    morph.current = run;
    run.then(() => {
      if (morph.current !== run) return;
      element.style.clipPath = "";
      if (leaving) setShrinking(false);
    });
  }, [state.full]);

  useEffect(() => {
    wasOpen.current = state.open !== null;
    const before = previous.current;
    previous.current = state.open;
    if (before === state.open) return;
    const active = document.activeElement;
    const inside = !!active && !!frame.current?.contains(active);
    if (state.open && !inside) frame.current?.focus({ preventScroll: true });
    if (!state.open && before && (!active || active === document.body || inside)) {
      bubbles.current[before]?.focus({ preventScroll: true });
    }
  }, [state.open, bubbles]);

  const hidden = reduce ? { opacity: 0 } : { x: "106%" };
  const shown = reduce ? { opacity: 1 } : { x: 0 };
  const titleId = `${id}-title`;

  return (
    <AnimatePresence initial={false}>
      {state.open ? (
        <motion.section
          key="dock-panel"
          ref={frame}
          id={id}
          className="dock-panel"
          data-full={covering || undefined}
          aria-labelledby={titleId}
          tabIndex={-1}
          initial={hidden}
          animate={shown}
          exit={hidden}
          transition={reduce ? { duration: 0.16 } : SLIDE}
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key !== "Escape" || event.defaultPrevented) return;
            if ((event.target as Element).closest(OWN_ESCAPE)) return;
            event.preventDefault();
            onStateChange(escapeDock(state));
          }}
        >
          <div ref={surface} className="dock-surface">
            <PanelHead
              panel={state.open}
              titleId={titleId}
              status={status(state.open)}
              full={state.full}
              onSwap={(panel) => onStateChange({ ...state, open: panel })}
              onFull={(full) => onStateChange({ ...state, full })}
              onClose={() => onStateChange({ open: null, full: false })}
            />
            <DockBody panel={state.open}>{content(state.open, covering)}</DockBody>
          </div>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
