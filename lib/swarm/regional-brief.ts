import { REGIONS, type RegionId } from "./build-swarm";
import type { Swarm, SwarmAgent, SwarmMessage, SwarmState } from "./types";

// What a regional agent reads before it thinks: its own rule report, its corridors and the lines
// in alert under them, and the messages exchanged in its branch this tick. The rules already did
// the arithmetic (medians, bunches, shares); the brief hands the model those findings, not raw GPS,
// so its job is to connect them, not to count.

/** Lines in alert passed to the model, the most severe first. Keeps the prompt small. */
const MAX_LINES = 40;
/** Messages passed to the model. */
const MAX_MESSAGES = 30;

export type RegionalBrief = {
  regiao: { id: RegionId; nome: string };
  /** Local time of the GPS reading, so the model can weigh rush hour against the small hours. */
  hora_local: string;
  /** What the rules said about the region. */
  leitura_por_regra: { estado: SwarmState; resumo: string };
  corredores: { id: string; nome: string; estado: SwarmState; resumo: string; linhas: number }[];
  linhas_em_alerta: {
    id: string;
    corredor: string;
    estado: SwarmState;
    resumo: string;
    veiculos: number;
    veiculos_com_achado: number;
  }[];
  mensagens: { tipo: SwarmMessage["kind"]; de: string; para: string; texto: string }[];
  /** Outside signals the rules cannot see (events, weather, citizen reports). Free text. */
  contexto: string[];
};

const SEVERITY: Record<SwarmState, number> = { ok: 0, atencao: 1, critico: 2 };

const LOCAL_TIME = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
  hour: "2-digit",
  minute: "2-digit",
});

/** The brief for one region, or null when the swarm has no agent for it. */
export function regionalBrief(
  swarm: Swarm,
  regionId: RegionId,
  contexto: string[] = [],
): RegionalBrief | null {
  const region = REGIONS.find((item) => item.id === regionId);
  const regional = swarm.agents.find((agent) => agent.id === `regional:${regionId}`);
  if (!region || !regional) return null;

  const corridors = swarm.agents.filter(
    (agent) => agent.level === "rota" && agent.parent === regional.id,
  );
  const corridorIds = new Set(corridors.map((agent) => agent.id));
  const lines = swarm.agents.filter(
    (agent) => agent.level === "linha" && agent.parent !== null && corridorIds.has(agent.parent),
  );
  const lineIds = new Set(lines.map((agent) => agent.id));

  const flaggedVehicles = new Map<string, number>();
  for (const agent of swarm.agents) {
    if (agent.level !== "veiculo" || !agent.parent || !lineIds.has(agent.parent)) continue;
    if (agent.state !== "ok") {
      flaggedVehicles.set(agent.parent, (flaggedVehicles.get(agent.parent) ?? 0) + 1);
    }
  }

  const alerting = lines
    .filter((agent) => agent.state !== "ok")
    .sort(
      (a, b) =>
        SEVERITY[b.state] - SEVERITY[a.state] ||
        (flaggedVehicles.get(b.id) ?? 0) - (flaggedVehicles.get(a.id) ?? 0) ||
        (a.id < b.id ? -1 : 1),
    )
    .slice(0, MAX_LINES);

  // Every agent of the branch, vehicles included, so a message to a bus counts.
  const branch = new Set<string>([regional.id, ...corridorIds, ...lineIds]);
  for (const agent of swarm.agents) {
    if (agent.level === "veiculo" && agent.parent && lineIds.has(agent.parent))
      branch.add(agent.id);
  }
  const messages = swarm.messages
    .filter((message) => branch.has(message.from) && branch.has(message.to))
    .sort((a, b) => SEVERITY[b.state] - SEVERITY[a.state])
    .slice(0, MAX_MESSAGES);

  return {
    regiao: { id: region.id, nome: region.name },
    hora_local: LOCAL_TIME.format(new Date(swarm.tick * 1000)),
    leitura_por_regra: { estado: regional.state, resumo: regional.summary },
    corredores: corridors.map((agent: SwarmAgent) => ({
      id: agent.id,
      nome: agent.label,
      estado: agent.state,
      resumo: agent.summary,
      linhas: agent.children,
    })),
    linhas_em_alerta: alerting.map((agent) => ({
      id: agent.id,
      corredor: agent.parent as string,
      estado: agent.state,
      resumo: agent.summary,
      veiculos: agent.children,
      veiculos_com_achado: flaggedVehicles.get(agent.id) ?? 0,
    })),
    mensagens: messages.map((message) => ({
      tipo: message.kind,
      de: message.from,
      para: message.to,
      texto: message.text,
    })),
    contexto: contexto
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 10),
  };
}
