"use client";

import { useRef, useState } from "react";
import type { AgentEvent, AgentId, MapHighlight, Proposal, Review } from "@/lib/agent/events";

export type Step =
  | { kind: "thinking"; id: string; text: string }
  | { kind: "text"; id: string; text: string }
  | { kind: "tool"; id: string; agent: AgentId; name: string; summary: string | null }
  | { kind: "review"; id: string; titulo: string; revisao: Review };

export type Decision = "pendente" | "aprovada" | "recusada";
export type Turn = {
  question: string;
  steps: Step[];
  error: string | null;
  /** A scripted run (AGENT_MODE=mock on the server), not the agents. */
  simulated: boolean;
};

/** Runs the agent route and folds its event stream into what the panel draws. */
export function useAgent(onHighlights: (highlights: MapHighlight[]) => void) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [proposals, setProposals] = useState<(Proposal & { decision: Decision })[]>([]);
  const [running, setRunning] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const turnsRef = useRef<Turn[]>([]);

  const update = (change: (turn: Turn) => Turn) => {
    turnsRef.current = turnsRef.current.map((turn, index, all) =>
      index === all.length - 1 ? change(turn) : turn,
    );
    setTurns(turnsRef.current);
  };

  const apply = (event: AgentEvent) => {
    switch (event.type) {
      case "simulated":
        update((turn) => ({ ...turn, simulated: true }));
        break;
      case "thinking":
      case "text":
        update((turn) => {
          const last = turn.steps.at(-1);
          if (last?.kind === event.type) {
            const merged = { ...last, text: last.text + event.delta };
            return { ...turn, steps: [...turn.steps.slice(0, -1), merged] };
          }
          const id = `${event.type}-${turn.steps.length}`;
          return { ...turn, steps: [...turn.steps, { kind: event.type, id, text: event.delta }] };
        });
        break;
      case "tool_start":
        update((turn) => ({
          ...turn,
          steps: [
            ...turn.steps,
            { kind: "tool", id: event.id, agent: event.agent, name: event.name, summary: null },
          ],
        }));
        break;
      case "tool_end":
        update((turn) => ({
          ...turn,
          steps: turn.steps.map((step) =>
            step.kind === "tool" && step.id === event.id
              ? { ...step, summary: event.summary }
              : step,
          ),
        }));
        break;
      case "map":
        onHighlights(event.highlights);
        break;
      case "review":
        update((turn) => ({
          ...turn,
          steps: [
            ...turn.steps,
            {
              kind: "review",
              id: `review-${event.id}`,
              titulo: event.titulo,
              revisao: event.revisao,
            },
          ],
        }));
        break;
      case "proposal":
        setProposals((all) => [...all, { ...event.proposal, decision: "pendente" }]);
        break;
      case "error":
        update((turn) => ({ ...turn, error: event.message }));
        break;
    }
  };

  const ask = async (question: string) => {
    // Earlier turns go back as plain text; the agent re-reads live data rather than old results.
    const history = turnsRef.current.flatMap((turn) => {
      const answer = turn.steps
        .filter((step) => step.kind === "text")
        .map((step) => step.text)
        .join("\n");
      return answer
        ? [
            { role: "user" as const, content: turn.question },
            { role: "assistant" as const, content: answer },
          ]
        : [];
    });
    turnsRef.current = [
      ...turnsRef.current,
      { question, steps: [], error: null, simulated: false },
    ];
    setTurns(turnsRef.current);
    setRunning(true);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [...history, { role: "user", content: question }] }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? `HTTP ${response.status}`);
      }
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) if (line) apply(JSON.parse(line) as AgentEvent);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        apply({ type: "error", message: error instanceof Error ? error.message : "erro" });
      }
    } finally {
      setRunning(false);
    }
  };

  // Folds a recorded event stream into a new turn through the same path as a live one. Only the
  // development fixture (demo-fixture.ts) calls it.
  const play = (question: string, events: AgentEvent[]) => {
    turnsRef.current = [
      ...turnsRef.current,
      { question, steps: [], error: null, simulated: false },
    ];
    setTurns(turnsRef.current);
    for (const event of events) apply(event);
  };

  const stop = () => abort.current?.abort();
  const decide = (id: string, decision: Decision) =>
    setProposals((all) => all.map((item) => (item.id === id ? { ...item, decision } : item)));

  return { turns, proposals, running, ask, stop, decide, play };
}
