import type { Tally } from "@/lib/swarm/tree";
import type { SwarmAgent, SwarmLevel } from "@/lib/swarm/types";

// pt-BR wording the inspector shares between the agent panel and the vehicle panel's slot.

const NOUN: Record<SwarmLevel, { one: string; many: string; feminine: boolean }> = {
  regional: { one: "regional", many: "regionais", feminine: true },
  rota: { one: "corredor", many: "corredores", feminine: false },
  linha: { one: "linha", many: "linhas", feminine: true },
  veiculo: { one: "veículo", many: "veículos", feminine: false },
};

const CHILD_LEVEL: Record<SwarmLevel, SwarmLevel | null> = {
  regional: "rota",
  rota: "linha",
  linha: "veiculo",
  veiculo: null,
};

/** "1 linha", "38 linhas", "412 veículos". */
export function countOf(level: SwarmLevel, n: number): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? NOUN[level].one : NOUN[level].many}`;
}

/** An adjective agreeing with the level's noun: "crítico" → "críticas" for 3 lines. */
function agree(level: SwarmLevel, n: number, stem: string): string {
  const ending = NOUN[level].feminine ? "a" : "o";
  return `${stem}${ending}${n === 1 ? "" : "s"}`;
}

/** The parts of a tally after its total: "3 críticas", "9 em atenção", "27 acordadas". */
export function tallyParts(level: SwarmLevel, tally: Tally): string[] {
  const parts: string[] = [];
  if (tally.critico) parts.push(`${tally.critico} ${agree(level, tally.critico, "crític")}`);
  if (tally.atencao) parts.push(`${tally.atencao} em atenção`);
  parts.push(`${tally.awake} ${agree(level, tally.awake, "acordad")}`);
  return parts;
}

/**
 * The report sentence as the panel shows it: without the agent's own name in front (the title
 * already says it) and starting with a capital.
 */
export function reportText(agent: SwarmAgent): string {
  let text = agent.summary.trim();
  const colon = text.indexOf(": ");
  if (colon > 0 && colon <= 48) {
    const head = text.slice(0, colon);
    if (head === agent.label || agent.label.endsWith(head) || head.endsWith(agent.label)) {
      text = text.slice(colon + 2);
    }
  }
  return text ? text[0].toUpperCase() + text.slice(1) : "";
}

/** One short line under an agent's name in the tree. */
export function rowStatus(agent: SwarmAgent): string {
  const child = CHILD_LEVEL[agent.level];
  if (!child) return reportText(agent) || (agent.awake ? "acordado" : "dormindo");
  if (agent.awake) return reportText(agent) || `acordado · ${countOf(child, agent.children)}`;
  return `dormindo · ${countOf(child, agent.children)}`;
}
