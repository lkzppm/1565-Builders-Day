"use client";

import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { agentName, STATE_NAME } from "@/lib/swarm/tree";
import type { SwarmAgent } from "@/lib/swarm/types";
import { LevelGlyph } from "../swarm-bits";
import { rowMotion, SLIDE } from "./motion";
import { rowStatus } from "./words";

export type AgentTreeProps = {
  /** The chain of command above `current`: the regional agent first, its direct superior last. */
  chain: readonly SwarmAgent[];
  current: SwarmAgent;
  /** Its direct subordinates, most urgent first. */
  subordinates?: readonly SwarmAgent[];
  /** A row other than the current one was pressed. */
  onWalk: (agent: SwarmAgent) => void;
  /** Names the tree for assistive tech and the agent bridge. */
  label: string;
  /** How many subordinates show before "Mostrar todos". */
  limit?: number;
};

/**
 * The chain of command drawn as a small tree: each superior one step in from the one above, this
 * agent marked as the current one, its subordinates one step further in. Nested lists, so a
 * screen reader hears the depth; connector lines come from styles/inspector.css.
 */
export function AgentTree({
  chain,
  current,
  subordinates = [],
  onWalk,
  label,
  limit = 6,
}: AgentTreeProps) {
  const [all, setAll] = useState(false);
  const listId = useId();
  const extra = subordinates.length - limit;
  const shown = all || extra <= 0 ? subordinates : subordinates.slice(0, limit);

  let node: ReactNode = (
    <li className="it-node">
      <Row agent={current} relation="este agente" />
      {subordinates.length ? (
        <>
          <ul
            id={listId}
            className="it-branch"
            aria-label={`Subordinados de ${agentName(current)}`}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              {shown.map((agent, index) => (
                <motion.li key={agent.id} className="it-node" {...rowMotion(index, limit)}>
                  <Row agent={agent} relation="subordinado" onWalk={onWalk} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          {extra > 0 ? (
            <motion.div layout="position" transition={SLIDE} className="it-more-wrap">
              <Button
                variant="quiet"
                size="sm"
                className="it-more"
                aria-expanded={all}
                aria-controls={listId}
                onClick={() => setAll((open) => !open)}
              >
                {all ? "Mostrar menos" : `Mostrar todos (${subordinates.length})`}
              </Button>
            </motion.div>
          ) : null}
        </>
      ) : null}
    </li>
  );
  for (let i = chain.length - 1; i >= 0; i--) {
    node = (
      <li className="it-node">
        <Row agent={chain[i]} relation="superior" onWalk={onWalk} />
        <ol className="it-branch">{node}</ol>
      </li>
    );
  }

  return (
    <ol className="it-tree" aria-label={label}>
      {node}
    </ol>
  );
}

function Row({
  agent,
  relation,
  onWalk,
}: {
  agent: SwarmAgent;
  relation: "superior" | "este agente" | "subordinado";
  onWalk?: (agent: SwarmAgent) => void;
}) {
  const name = `${agent.level === "regional" ? "Regional " : ""}${agentName(agent)}`;
  const status = rowStatus(agent);
  // Spoken as one phrase: inline spans would run the name, status and state together.
  const spoken = `${relation}: ${name}, ${STATE_NAME[agent.state]}, ${status}`;
  const face = (
    <>
      <LevelGlyph level={agent.level} className="it-glyph" />
      <span className="it-row-text">
        <span className="it-row-name">{agentName(agent)}</span>
        <span className="it-row-status">{status}</span>
      </span>
      <span className="it-dot" data-state={agent.state} aria-hidden="true" />
    </>
  );
  if (!onWalk) {
    return (
      <div className="it-row" aria-current="true" data-current="">
        <span className="sr-only">{spoken}</span>
        <span className="it-row-face" aria-hidden="true">
          {face}
        </span>
      </div>
    );
  }
  return (
    <button type="button" className="it-row" aria-label={spoken} onClick={() => onWalk(agent)}>
      {face}
    </button>
  );
}
