"use client";

import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import {
  type RefObject,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { VehiclePanel } from "@/components/map/vehicle-panel";
import { Button } from "@/components/ui/button";
import { type AgentBranch, agentBranch, agentName, indexSwarm, LEVEL_ROLE } from "@/lib/swarm/tree";
import type { Swarm } from "@/lib/swarm/types";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import type { Selection } from "../selection";
import { LevelGlyph, StateChip } from "../swarm-bits";
import { AgentTree } from "./agent-tree";
import { Appear, EASE_OUT, SLIDE, Swap } from "./motion";
import { Below, lineFacts, Messages, Report, selectionOf, useKept, Wake } from "./parts";
import { VehicleAgents } from "./vehicle-agents";

export type InspectorProps = {
  /** What is picked on the map, or null: the panel is closed. */
  selection: Selection | null;
  swarm: Swarm | null;
  snapshot: TrafficSnapshot | null;
  /** Walk the tree (pick a superior, a subordinate, a vehicle) or close the panel (null). */
  onSelect: (next: Selection | null) => void;
};

const PHONE = "(max-width: 40rem)";

function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}
const isPhone = () => window.matchMedia(PHONE).matches;

type Kind = Selection["kind"] | null;

/**
 * The panel at the left of the Prefeitura's map for what was picked: an agent (its place in the
 * tree and what it reported) or a vehicle (its live facts and the agents above it). Walking from
 * one pick to the next changes the content in place; only opening and closing move the panel.
 */
export function Inspector({ selection, swarm, snapshot, onSelect }: InspectorProps) {
  const kind: Kind = selection?.kind ?? null;
  // The kind shown before this one: an agent panel taking over from the vehicle panel fades in
  // where that one stood, instead of sliding in as if the inspector had just opened.
  const [trail, setTrail] = useState<{ current: Kind; previous: Kind }>({
    current: kind,
    previous: null,
  });
  if (trail.current !== kind) setTrail({ current: kind, previous: trail.current });

  const vehicleId = selection?.kind === "vehicle" ? selection.id : null;
  const agentId = selection?.kind === "agent" ? selection.id : null;
  const close = () => onSelect(null);

  const vehicleLine = vehicleId
    ? snapshot?.vehicles.find((vehicle) => vehicle.id === vehicleId)?.line
    : null;
  const lineAgent =
    swarm && vehicleLine ? indexSwarm(swarm).byId.get(`linha:${vehicleLine}`) : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <VehiclePanel
        vehicleId={vehicleId}
        snapshot={snapshot}
        onClose={close}
        onShowLine={lineAgent ? () => onSelect({ kind: "agent", id: lineAgent.id }) : undefined}
      >
        {vehicleId ? (
          <VehicleAgents vehicleId={vehicleId} swarm={swarm} onSelect={onSelect} />
        ) : null}
      </VehiclePanel>
      <AgentPanel
        agentId={agentId}
        handoff={kind === "vehicle"}
        fromVehicle={trail.previous === "vehicle"}
        swarm={swarm}
        snapshot={snapshot}
        onSelect={onSelect}
      />
    </MotionConfig>
  );
}

type AgentPanelProps = {
  agentId: string | null;
  /** The vehicle panel takes over: leave with a fade, not a slide. */
  handoff: boolean;
  /** Opened from the vehicle panel: arrive with a fade, not a slide. */
  fromVehicle: boolean;
  swarm: Swarm | null;
  snapshot: TrafficSnapshot | null;
  onSelect: (next: Selection | null) => void;
};

function AgentPanel({ agentId, handoff, fromVehicle, swarm, snapshot, onSelect }: AgentPanelProps) {
  const found = useMemo(
    () => (swarm && agentId ? agentBranch(swarm, agentId) : null),
    [swarm, agentId],
  );
  const { value: branch, lost } = useKept(agentId, found);
  const reduce = useReducedMotion();
  const headingId = useId();
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false);
  const away = phone ? { opacity: 0, y: 24 } : { opacity: 0, x: -24 };

  return (
    <AnimatePresence custom={handoff}>
      {agentId && branch ? (
        <motion.aside
          key="agent-panel"
          className="vehicle-panel material inspector-panel"
          layoutScroll
          aria-labelledby={headingId}
          custom={handoff}
          initial={reduce ? false : fromVehicle ? { opacity: 0 } : away}
          animate={{ opacity: 1, x: 0, y: 0, transition: { duration: 0.22, ease: EASE_OUT } }}
          variants={{
            gone: (leavingForVehicle: boolean) =>
              leavingForVehicle
                ? { opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } }
                : { ...away, transition: { duration: 0.15, ease: EASE_OUT } },
          }}
          exit={reduce ? undefined : "gone"}
        >
          <AgentBody
            headingId={headingId}
            branch={branch}
            lost={lost}
            swarm={swarm}
            snapshot={snapshot}
            onSelect={onSelect}
          />
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}

type BodyProps = {
  headingId: string;
  branch: AgentBranch;
  lost: boolean;
  swarm: Swarm | null;
  snapshot: TrafficSnapshot | null;
  onSelect: (next: Selection | null) => void;
};

function AgentBody(props: BodyProps) {
  const { branch, onSelect } = props;
  const root = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { agent } = branch;

  // Not a modal: Escape closes it from the panel or the map, not while typing elsewhere.
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const active = document.activeElement;
      const fromPanel = active && root.current?.contains(active);
      const fromMap = !active || active === document.body || active.closest(".traffic-map-canvas");
      if (fromPanel || fromMap) selectRef.current(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div ref={root} className="vp it">
      <div className="vp-head">
        <span className="vp-mode it-role">
          <LevelGlyph level={agent.level} />
          {LEVEL_ROLE[agent.level]}
        </span>
        <Button
          variant="quiet"
          size="sm"
          iconOnly
          aria-label="Fechar"
          className="vp-close"
          onClick={() => onSelect(null)}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" className="vp-close-icon">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </Button>
      </div>
      {/* Keyed by agent: walking the tree swaps the content with a short fade, never a slide. */}
      <motion.div
        key={agent.id}
        className="it-content"
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.12, ease: EASE_OUT } }}
      >
        <AgentContent {...props} root={root} />
      </motion.div>
    </div>
  );
}

function AgentContent({
  headingId,
  branch,
  lost,
  swarm,
  snapshot,
  onSelect,
  root,
}: BodyProps & { root: RefObject<HTMLDivElement | null> }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const treeId = useId();
  const belowId = useId();
  const messagesId = useId();
  const { agent } = branch;
  const facts = lineFacts(snapshot, agent);

  // Mounts once per agent. Focus moves to the new name on opening and when the person walked from
  // inside the panel (the pressed row is gone); a pick on the map leaves focus on the map.
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body || root.current?.contains(active)) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [root]);

  return (
    <>
      <h2 ref={heading} id={headingId} tabIndex={-1} className="vp-title it-title">
        {agentName(agent)}
      </h2>
      <p className="it-status">
        <Swap value={agent.state}>
          <StateChip state={agent.state} />
        </Swap>
        <Wake agent={agent} />
        <Appear show={lost}>Fora desta leitura</Appear>
      </p>

      <Report agent={agent} />

      <section className="it-section" aria-labelledby={treeId}>
        <h3 id={treeId} className="it-section-title">
          Cadeia de comando
        </h3>
        <AgentTree
          chain={branch.ancestors}
          current={agent}
          subordinates={branch.children}
          label={`Cadeia de comando de ${agentName(agent)}`}
          onWalk={(next) => onSelect(selectionOf(next))}
        />
      </section>

      {branch.belowByLevel.length ? (
        <motion.section
          layout="position"
          transition={SLIDE}
          className="it-section"
          aria-labelledby={belowId}
        >
          <h3 id={belowId} className="it-section-title">
            Abaixo deste agente
          </h3>
          <Below branch={branch} />
          {facts ? (
            <p className="it-fact">
              <Swap value={facts} block>
                {facts}
              </Swap>
            </p>
          ) : null}
        </motion.section>
      ) : null}

      <motion.section
        layout="position"
        transition={SLIDE}
        className="it-section"
        aria-labelledby={messagesId}
      >
        <h3 id={messagesId} className="it-section-title">
          Mensagens desta leitura
        </h3>
        <Messages branch={branch} swarm={swarm} onSelect={onSelect} />
      </motion.section>
    </>
  );
}
