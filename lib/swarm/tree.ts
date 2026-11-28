import type { Swarm, SwarmAgent, SwarmLevel, SwarmMessage, SwarmState } from "./types";

// Reading the agent tree around one agent: who it answers to, who answers to it, and what it said
// and heard in this tick. Pure, and indexed once per swarm object, so the panels and the map ask
// for the same branch without each walking thousands of agents.

/** The level in one pt-BR word, as the panels name it. "rota" is a corridor to a reader. */
export const LEVEL_NAME: Record<SwarmLevel, string> = {
  regional: "Regional",
  rota: "Corredor",
  linha: "Linha",
  veiculo: "Veículo",
};

/** The agent's role, spelled out. */
export const LEVEL_ROLE: Record<SwarmLevel, string> = {
  regional: "Agente regional",
  rota: "Agente de corredor",
  linha: "Agente de linha",
  veiculo: "Agente de veículo",
};

export const STATE_NAME: Record<SwarmState, string> = {
  ok: "normal",
  atencao: "atenção",
  critico: "crítico",
};

/** A report goes up; a query and a directive come down. */
export const MESSAGE_KIND: Record<SwarmMessage["kind"], { name: string; arrow: "↑" | "↓" }> = {
  relatorio: { name: "Relatório", arrow: "↑" },
  consulta: { name: "Consulta", arrow: "↓" },
  diretiva: { name: "Diretiva", arrow: "↓" },
};

const SEVERITY: Record<SwarmState, number> = { ok: 0, atencao: 1, critico: 2 };

/** "Linha 474", "Metrô L1", "Ônibus 474 · B27231", "Corredor Madureira", "Zona Norte". */
export function agentName(agent: SwarmAgent): string {
  if (agent.level === "linha") {
    return agent.mode === "metro" ? `Metrô ${agent.label}` : `Linha ${agent.label}`;
  }
  if (agent.level === "veiculo") {
    const kind = agent.mode === "brt" ? "BRT" : agent.mode === "metro" ? "Trem" : "Ônibus";
    return `${kind} ${agent.label}`;
  }
  return agent.label;
}

/** "regra", "simulacao" or "llm:<model>", in words. */
export function authorName(author: string): string {
  if (author === "regra") return "regra (sem modelo)";
  if (author === "simulacao") return "simulação (sem modelo)";
  return author.startsWith("llm:") ? author.slice(4) : author;
}

export type SwarmIndex = {
  byId: ReadonlyMap<string, SwarmAgent>;
  /** Direct subordinates: most severe first, then the awake ones, then by name. */
  childrenOf: ReadonlyMap<string, readonly SwarmAgent[]>;
  /** The helper agent riding a vehicle, by `Vehicle.id`. */
  byVehicle: ReadonlyMap<string, SwarmAgent>;
  sentBy: ReadonlyMap<string, readonly SwarmMessage[]>;
  receivedBy: ReadonlyMap<string, readonly SwarmMessage[]>;
};

const indexes = new WeakMap<Swarm, SwarmIndex>();
const NONE: readonly never[] = [];

const byUrgency = (a: SwarmAgent, b: SwarmAgent) =>
  SEVERITY[b.state] - SEVERITY[a.state] ||
  Number(b.awake) - Number(a.awake) ||
  a.label.localeCompare(b.label, "pt-BR", { numeric: true });

/** Lookups over one swarm, built on first use and kept for as long as the swarm object lives. */
export function indexSwarm(swarm: Swarm): SwarmIndex {
  const kept = indexes.get(swarm);
  if (kept) return kept;
  const byId = new Map<string, SwarmAgent>();
  const childrenOf = new Map<string, SwarmAgent[]>();
  const byVehicle = new Map<string, SwarmAgent>();
  const sentBy = new Map<string, SwarmMessage[]>();
  const receivedBy = new Map<string, SwarmMessage[]>();
  const push = <T>(map: Map<string, T[]>, key: string, value: T) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };
  for (const agent of swarm.agents) {
    byId.set(agent.id, agent);
    if (agent.vehicleId) byVehicle.set(agent.vehicleId, agent);
    if (agent.parent) push(childrenOf, agent.parent, agent);
  }
  for (const list of childrenOf.values()) list.sort(byUrgency);
  for (const message of swarm.messages) {
    push(sentBy, message.from, message);
    push(receivedBy, message.to, message);
  }
  const index: SwarmIndex = { byId, childrenOf, byVehicle, sentBy, receivedBy };
  indexes.set(swarm, index);
  return index;
}

export type Tally = { total: number; awake: number; critico: number; atencao: number };

const emptyTally = (): Tally => ({ total: 0, awake: 0, critico: 0, atencao: 0 });

function count(tally: Tally, agent: SwarmAgent) {
  tally.total++;
  if (agent.awake) tally.awake++;
  if (agent.state === "critico") tally.critico++;
  if (agent.state === "atencao") tally.atencao++;
}

export type AgentBranch = {
  agent: SwarmAgent;
  /** The chain of command above it: the regional agent first, its direct superior last. */
  ancestors: SwarmAgent[];
  /** Direct subordinates, most urgent first. */
  children: readonly SwarmAgent[];
  /** Every agent under it, at any depth. */
  below: Tally;
  /** The same count per level under it, the highest level first. Empty for a vehicle agent. */
  belowByLevel: { level: SwarmLevel; tally: Tally }[];
  /** This tick's messages it sent and received. */
  sent: readonly SwarmMessage[];
  received: readonly SwarmMessage[];
};

const LEVELS_TOP_DOWN: readonly SwarmLevel[] = ["regional", "rota", "linha", "veiculo"];

/** The tree around one agent, or null when this swarm has no such agent. */
export function agentBranch(swarm: Swarm, agentId: string): AgentBranch | null {
  const index = indexSwarm(swarm);
  const agent = index.byId.get(agentId);
  if (!agent) return null;
  const ancestors: SwarmAgent[] = [];
  // The depth guard keeps a malformed feed (a cycle) from hanging the page.
  for (let at = agent, depth = 0; at.parent && depth < 8; depth++) {
    const parent = index.byId.get(at.parent);
    if (!parent) break;
    ancestors.unshift(parent);
    at = parent;
  }
  const below = emptyTally();
  const perLevel = new Map<SwarmLevel, Tally>();
  const queue = [...(index.childrenOf.get(agentId) ?? NONE)];
  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    count(below, item);
    let tally = perLevel.get(item.level);
    if (!tally) {
      tally = emptyTally();
      perLevel.set(item.level, tally);
    }
    count(tally, item);
    const children = index.childrenOf.get(item.id);
    if (children) queue.push(...children);
  }
  return {
    agent,
    ancestors,
    children: index.childrenOf.get(agentId) ?? NONE,
    below,
    belowByLevel: LEVELS_TOP_DOWN.filter((level) => perLevel.has(level)).map((level) => ({
      level,
      tally: perLevel.get(level) as Tally,
    })),
    sent: index.sentBy.get(agentId) ?? NONE,
    received: index.receivedBy.get(agentId) ?? NONE,
  };
}

/**
 * What the map lights for a picked agent: the path from the regional agent down to it (inclusive,
 * top first) and its direct subordinates. Null when the swarm has no such agent.
 */
export function branchIds(
  swarm: Swarm,
  agentId: string,
): { lineage: string[]; children: string[] } | null {
  const branch = agentBranch(swarm, agentId);
  if (!branch) return null;
  return {
    lineage: [...branch.ancestors.map((agent) => agent.id), branch.agent.id],
    children: branch.children.map((agent) => agent.id),
  };
}

/** The id of the helper agent riding a vehicle, or null (a vehicle with no known line has none). */
export function vehicleAgentId(swarm: Swarm | null, vehicleId: string): string | null {
  return swarm ? (indexSwarm(swarm).byVehicle.get(vehicleId)?.id ?? null) : null;
}
