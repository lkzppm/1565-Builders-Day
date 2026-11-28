"use client";

import { AnimatePresence, motion } from "motion/react";
import { useId, useMemo } from "react";
import { agentBranch, vehicleAgentId } from "@/lib/swarm/tree";
import type { Swarm } from "@/lib/swarm/types";
import type { Selection } from "../selection";
import { AgentTree } from "./agent-tree";
import { Appear, EASE_OUT } from "./motion";
import { Messages, Report, selectionOf, useKept } from "./parts";

/**
 * "Agentes deste veículo", in the vehicle panel's slot: the chain of command from the regional
 * agent down to the helper riding this vehicle, the helper's report and this tick's messages.
 */
export function VehicleAgents({
  vehicleId,
  swarm,
  onSelect,
}: {
  vehicleId: string;
  swarm: Swarm | null;
  onSelect: (next: Selection) => void;
}) {
  const headingId = useId();
  const found = useMemo(() => {
    const helper = vehicleAgentId(swarm, vehicleId);
    return swarm && helper ? agentBranch(swarm, helper) : null;
  }, [swarm, vehicleId]);
  const { value: branch, lost } = useKept(vehicleId, found);
  const shown = Boolean(swarm || branch);

  // Present when the panel opens: the panel's own entrance carries it. Arriving later (the swarm
  // came after the vehicle, or this vehicle gained a helper) it fades and rises in on its own.
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {shown ? (
        <motion.section
          key={`${vehicleId}:${branch ? "agents" : "none"}`}
          className="it-section it-in-vehicle"
          aria-labelledby={headingId}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT } }}
          exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } }}
        >
          <div className="it-section-head">
            <h3 id={headingId} className="it-section-title">
              Agentes deste veículo
            </h3>
            <Appear show={lost}>Fora desta leitura</Appear>
          </div>
          {branch ? (
            <>
              <AgentTree
                chain={branch.ancestors}
                current={branch.agent}
                label="Cadeia de comando deste veículo"
                onWalk={(agent) => onSelect(selectionOf(agent))}
              />
              <Report agent={branch.agent} />
              <h4 className="it-subtitle">Mensagens desta leitura</h4>
              <Messages branch={branch} swarm={swarm} onSelect={onSelect} />
            </>
          ) : (
            <p className="it-empty">
              Sem agente: este veículo não tem linha conhecida nesta leitura.
            </p>
          )}
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}
