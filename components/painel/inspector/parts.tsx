"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type AgentBranch,
  agentName,
  authorName,
  indexSwarm,
  MESSAGE_KIND,
} from "@/lib/swarm/tree";
import type { Swarm, SwarmAgent, SwarmMessage } from "@/lib/swarm/types";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { agentReadNote } from "../llm-words";
import type { Selection } from "../selection";
import { useSwarmLlmContext } from "../use-swarm-llm";
import { rowMotion, SLIDE, Swap } from "./motion";
import { countOf, reportText, tallyParts } from "./words";

/** Where a press on an agent leads: a vehicle helper's press picks its vehicle. */
export function selectionOf(agent: SwarmAgent): Selection {
  return agent.level === "veiculo" && agent.vehicleId
    ? { kind: "vehicle", id: agent.vehicleId }
    : { kind: "agent", id: agent.id };
}

/**
 * The last value seen under a key, kept when a new reading no longer has it (the swarm is rebuilt
 * every 20 s and corridors come and go), the way VehiclePanel keeps a vehicle that lost its signal.
 */
export function useKept<T>(
  key: string | null,
  value: T | null,
): { value: T | null; lost: boolean } {
  const [last, setLast] = useState<{ key: string; value: T } | null>(null);
  useEffect(() => {
    if (key && value) setLast({ key, value });
  }, [key, value]);
  if (value) return { value, lost: false };
  if (key && last?.key === key) return { value: last.value, lost: true };
  return { value: null, lost: false };
}

/** The agent's report sentence and who wrote it: a rule must never pass for a model. */
export function Report({ agent }: { agent: SwarmAgent }) {
  const read = agentReadNote(agent, useSwarmLlmContext()?.reading ?? null);
  const text =
    reportText(agent) ||
    (agent.awake ? "Sem relatório nesta leitura." : "Nada a relatar nesta leitura.");
  return (
    <div className="it-report">
      <p className="it-report-text">
        <Swap value={text} block>
          {text}
        </Swap>
      </p>
      <p className="it-report-author">Relatório escrito por {authorName(agent.author)}</p>
      {read ? <p className="it-report-author">{read}</p> : null}
    </div>
  );
}

/** "acordado" (a trigger fired this reading) or "dormindo" (it reported nothing). */
export function Wake({ agent }: { agent: SwarmAgent }) {
  return (
    <Swap value={agent.awake ? "awake" : "asleep"}>
      <span className="it-wake" data-awake={agent.awake ? "" : undefined}>
        {agent.awake ? "acordado" : "dormindo"}
      </span>
    </Swap>
  );
}

const MESSAGE_LIMIT = 4;
const SEVERITY = { critico: 2, atencao: 1, ok: 0 } as const;

type Line = { message: SwarmMessage; sent: boolean; other: string };

/** This tick's messages to and from one agent; each other agent's name walks there. */
export function Messages({
  branch,
  swarm,
  onSelect,
}: {
  branch: Pick<AgentBranch, "sent" | "received">;
  swarm: Swarm | null;
  onSelect: (next: Selection) => void;
}) {
  const [all, setAll] = useState(false);
  const listId = useId();
  const byId = swarm ? indexSwarm(swarm).byId : null;
  const lines: Line[] = [
    ...branch.sent.map((message) => ({ message, sent: true, other: message.to })),
    ...branch.received.map((message) => ({ message, sent: false, other: message.from })),
  ].sort((a, b) => SEVERITY[b.message.state] - SEVERITY[a.message.state]);

  if (!lines.length) return <p className="it-empty">Nenhuma mensagem nesta leitura.</p>;

  const extra = lines.length - MESSAGE_LIMIT;
  const shown = all || extra <= 0 ? lines : lines.slice(0, MESSAGE_LIMIT);
  return (
    <>
      <ul id={listId} className="it-msgs">
        <AnimatePresence mode="popLayout" initial={false}>
          {shown.map(({ message, sent, other }, index) => {
            const kind = MESSAGE_KIND[message.kind];
            const agent = byId?.get(other);
            return (
              <motion.li
                key={message.id}
                className="it-msg"
                data-state={message.state}
                {...rowMotion(index, MESSAGE_LIMIT)}
              >
                <p className="it-msg-head">
                  <span className="it-msg-kind" data-kind={message.kind}>
                    <span aria-hidden="true">{kind.arrow}</span> {kind.name}
                  </span>
                  <span className="it-msg-dir">{sent ? "para" : "de"}</span>
                  {agent ? (
                    <button
                      type="button"
                      className="it-link"
                      onClick={() => onSelect(selectionOf(agent))}
                    >
                      {agentName(agent)}
                    </button>
                  ) : (
                    <span className="it-msg-other">
                      {other.split(":").slice(1).join(":") || other}
                    </span>
                  )}
                </p>
                <p className="it-msg-text">{message.text}</p>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {extra > 0 ? (
        <motion.div layout="position" transition={SLIDE} className="it-more-wrap">
          <Button
            variant="quiet"
            size="sm"
            className="it-more it-more-flat"
            aria-expanded={all}
            aria-controls={listId}
            onClick={() => setAll((open) => !open)}
          >
            {all ? "Mostrar menos" : `Mostrar todas (${lines.length})`}
          </Button>
        </motion.div>
      ) : null}
    </>
  );
}

/** "38 linhas · 3 críticas · 9 em atenção · 27 acordadas", with a bar of the troubled share. */
export function Below({ branch }: { branch: AgentBranch }) {
  return (
    <ul className="it-tallies">
      {branch.belowByLevel.map(({ level, tally }) => {
        const share = (n: number) => (tally.total ? n / tally.total : 0);
        const total = countOf(level, tally.total);
        const parts = tallyParts(level, tally).join(" · ");
        return (
          <li key={level} className="it-tally">
            <Swap value={`${total} ${parts}`} block>
              <span className="it-tally-line">
                <strong>{total}</strong>
                <span>{parts}</span>
              </span>
            </Swap>
            {/* Two layers scaled from the left: they glide to a new share between readings. */}
            <span className="it-bar" aria-hidden="true">
              <span
                data-state="atencao"
                style={{ transform: `scaleX(${share(tally.critico + tally.atencao)})` }}
              />
              <span data-state="critico" style={{ transform: `scaleX(${share(tally.critico)})` }} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** A line's vehicles in this reading: how fast they go and how many crawl. */
export function lineFacts(snapshot: TrafficSnapshot | null, agent: SwarmAgent): string | null {
  if (agent.level !== "linha" || !snapshot) return null;
  const vehicles = snapshot.vehicles.filter((vehicle) => vehicle.line === agent.label);
  if (!vehicles.length) return null;
  const avg = Math.round(vehicles.reduce((sum, v) => sum + v.speedKmh, 0) / vehicles.length);
  if (vehicles.every((vehicle) => vehicle.estimated)) {
    const trains = vehicles.length === 1 ? "1 trem" : `${vehicles.length} trens`;
    return `${trains} na grade agora · média estimada de ${avg} km/h`;
  }
  const slow = vehicles.filter((vehicle) => vehicle.speedKmh < 10).length;
  return `No GPS agora: média de ${avg} km/h · ${slow} abaixo de 10 km/h`;
}
