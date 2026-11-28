import type { Swarm, SwarmMessage, SwarmState } from "./types";

// A model reading of the swarm: what POST /api/swarm/llm returns and the panel lays over the rule
// tree. Only the agents the model read are in it (lines and regionals; the vehicle level stays
// rules, see spec/08-agentes-llm.md); every other agent keeps the rule's words. The rule tree is
// rebuilt on every GPS reading (~30 s) while a model reading lasts ~5 min, so a reading is applied
// by agent id over whichever tree is current.

/** How often a server instance may start a model run, and how often the panel asks for one. */
export const LLM_READING_INTERVAL_MS = 5 * 60_000;

/** One agent the model read: what replaces the rule's state and words on screen. */
export type LlmAgentRead = {
  /** The agent's id in the rule tree: "linha:474", "regional:zona-norte". */
  id: string;
  state: SwarmState;
  /** One pt-BR sentence. */
  summary: string;
  /** "llm:<model id>" when a model wrote it; "simulacao" for a canned reading (AGENT_MODE=mock). */
  author: string;
};

export type LlmReading = {
  /** "modelo": the model read the swarm. "simulacao": AGENT_MODE=mock, canned words, no model call. */
  source: "modelo" | "simulacao";
  /** The model id the calls went to, e.g. "claude-opus-5-5". */
  model: string;
  /** Unix seconds of the GPS reading the run was built on (the rule swarm's `tick`). */
  tick: number;
  /** When the run started and ended, epoch ms. */
  startedAt: number;
  finishedAt: number;
  /** US$ the whole run cost (costUsd over every call); 0 for a simulation. */
  costUsd: number;
  calls: { total: number; failed: number; linha: number; regional: number };
  agents: LlmAgentRead[];
  /** What the models wrote that the rules did not: directives down the branch, regional reports. */
  messages: SwarmMessage[];
};

/** The body of POST /api/swarm/llm, on success and on failure alike. */
export type LlmReadingResponse = {
  /** The latest reading: fresh, or the one this instance kept from its last run. Null when none. */
  reading: LlmReading | null;
  /** True when `reading` is the kept one and no model was called for this request. */
  cached: boolean;
  /** Epoch ms after which this instance may start a new run. */
  nextRunAt: number;
  /** Short pt-BR message for the operator, set on any failure (with or without a kept reading). */
  error?: string;
};

/**
 * The rule tree with a model reading laid over it, by agent id: each read agent present in the
 * tree takes the reading's state, summary and author (everything else, awake included, stays the
 * rule's); ids the tree no longer has are skipped. The reading's messages join the tree's when both
 * ends are in it, once per id. Pure; returns `swarm` itself when there is nothing to change, so a
 * memo or an index keyed on the object stays valid.
 */
export function applyLlmReading(swarm: Swarm, reading: LlmReading | null): Swarm {
  if (!reading) return swarm;
  const reads = new Map(reading.agents.map((read) => [read.id, read]));
  let changed = false;
  const agents = swarm.agents.map((agent) => {
    const read = reads.get(agent.id);
    if (
      !read ||
      (read.state === agent.state && read.summary === agent.summary && read.author === agent.author)
    ) {
      return agent;
    }
    changed = true;
    return { ...agent, state: read.state, summary: read.summary, author: read.author };
  });
  const ids = new Set(swarm.agents.map((agent) => agent.id));
  const seen = new Set(swarm.messages.map((message) => message.id));
  const added: SwarmMessage[] = [];
  for (const message of reading.messages) {
    if (seen.has(message.id) || !ids.has(message.from) || !ids.has(message.to)) continue;
    seen.add(message.id);
    added.push(message);
  }
  if (!changed && !added.length) return swarm;
  return {
    ...swarm,
    agents: changed ? agents : swarm.agents,
    messages: added.length ? [...swarm.messages, ...added] : swarm.messages,
  };
}
