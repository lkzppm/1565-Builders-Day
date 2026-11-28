import { REGIONS, type RegionId, regionOf } from "@/lib/swarm/build-swarm";
import { agentName, indexSwarm } from "@/lib/swarm/tree";
import {
  SWARM_LEVELS,
  type Swarm,
  type SwarmAgent,
  type SwarmLevel,
  type SwarmMessage,
  type SwarmState,
} from "@/lib/swarm/types";
import {
  type SpeedBand,
  speedBand,
  type TrafficSnapshot,
  type Vehicle,
  type VehicleMode,
} from "@/lib/traffic/types";
import { formatCount, formatKmhRounded, plural } from "./format";

// Everything the "Relatórios" dashboard and the city strip show, derived from one GPS reading and
// the agent tree built from it. Pure, so the arithmetic and the wording are tested without a DOM.
// Estimated metro trains are positions from the timetable, not GPS: they never enter a speed.

export const SEVERITY: Record<SwarmState, number> = { ok: 0, atencao: 1, critico: 2 };

export type Bands = Record<SpeedBand, number>;

const emptyBands = (): Bands => ({ slow: 0, medium: 0, free: 0 });

/** A GPS fix, not an estimate. Metro trains count as estimates even unflagged, as the swarm does. */
export const isMeasured = (vehicle: Vehicle) =>
  vehicle.estimated !== true && vehicle.mode !== "metro";

export type CityMetrics = {
  /** Vehicles with a GPS fix in this reading. */
  measured: number;
  /** Estimated metro trains: shown, never averaged. */
  estimated: number;
  averageKmh: number | null;
  /** GPS vehicles under SLOW_KMH, and their share of the GPS vehicles. */
  slow: number;
  slowShare: number | null;
  bands: Bands;
  modes: { mode: VehicleMode; count: number; estimated: boolean }[];
};

const MODES: readonly VehicleMode[] = ["onibus", "brt", "metro"];

export function cityMetrics(snapshot: TrafficSnapshot | null): CityMetrics {
  const bands = emptyBands();
  const modes = new Map<VehicleMode, number>();
  let measured = 0;
  let estimated = 0;
  let sum = 0;
  for (const vehicle of snapshot?.vehicles ?? []) {
    modes.set(vehicle.mode, (modes.get(vehicle.mode) ?? 0) + 1);
    if (!isMeasured(vehicle)) {
      estimated++;
      continue;
    }
    measured++;
    sum += vehicle.speedKmh;
    bands[speedBand(vehicle.speedKmh)]++;
  }
  return {
    measured,
    estimated,
    averageKmh: measured ? sum / measured : null,
    slow: bands.slow,
    slowShare: measured ? bands.slow / measured : null,
    bands,
    modes: MODES.map((mode) => ({
      mode,
      count: modes.get(mode) ?? 0,
      estimated: mode === "metro",
    })),
  };
}

export type LevelRow = {
  level: SwarmLevel;
  total: number;
  awake: number;
  critico: number;
  atencao: number;
};

export type SwarmMetrics = {
  /** Top of the tree first: regional, corredor, linha, veículo. */
  levels: LevelRow[];
  total: number;
  awake: number;
  /** Agents in each state above the vehicle helpers: the escalations an operator looks at. */
  critical: number;
  attention: number;
  messages: Record<SwarmMessage["kind"], number> & { total: number };
  /**
   * Who wrote the agents' reports: a rule in code, a model ("llm:<model>"), or a canned
   * simulation of the model ("simulacao", AGENT_MODE=mock).
   */
  authors: { rules: number; models: number; simulated?: number };
};

export function swarmMetrics(swarm: Swarm | null): SwarmMetrics {
  const rows = new Map<SwarmLevel, LevelRow>(
    SWARM_LEVELS.map((level) => [level, { level, total: 0, awake: 0, critico: 0, atencao: 0 }]),
  );
  let models = 0;
  let simulated = 0;
  let awake = 0;
  for (const agent of swarm?.agents ?? []) {
    const row = rows.get(agent.level);
    if (!row) continue;
    row.total++;
    if (agent.awake) {
      row.awake++;
      awake++;
    }
    if (agent.state === "critico") row.critico++;
    if (agent.state === "atencao") row.atencao++;
    if (agent.author.startsWith("llm:")) models++;
    else if (agent.author === "simulacao") simulated++;
  }
  const levels = [...SWARM_LEVELS].reverse().map((level) => rows.get(level) as LevelRow);
  const upper = levels.filter((row) => row.level !== "veiculo");
  const messages = { relatorio: 0, consulta: 0, diretiva: 0, total: 0 };
  for (const message of swarm?.messages ?? []) {
    messages[message.kind]++;
    messages.total++;
  }
  const total = swarm?.agents.length ?? 0;
  return {
    levels,
    total,
    awake,
    critical: upper.reduce((sum, row) => sum + row.critico, 0),
    attention: upper.reduce((sum, row) => sum + row.atencao, 0),
    messages,
    authors: { rules: total - models - simulated, models, simulated },
  };
}

/** "Linha 474: comboio…" → "Comboio…": the speaker is already named in the row. */
export function stripSpeaker(text: string, speaker: string): string {
  const rest = text.startsWith(`${speaker}: `) ? text.slice(speaker.length + 2) : text;
  return rest ? rest[0].toUpperCase() + rest.slice(1) : rest;
}

const BUNCH = /^comboio de (\d+) veículos perto de (.+)$/i;
const places = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

/**
 * A line agent's findings, folded for a table cell: five "comboio de 2 veículos perto de Irajá"
 * become "5 comboios (11 veículos) perto de Irajá, Maracanã e mais 1". One bunch stays as said.
 */
export function condenseFinding(text: string): string {
  const bunches: { size: number; place: string }[] = [];
  const rest: string[] = [];
  for (const part of text.split("; ")) {
    const match = BUNCH.exec(part);
    if (match) bunches.push({ size: Number(match[1]), place: match[2] });
    else rest.push(part);
  }
  if (bunches.length < 2) return text;
  const where = [...new Set(bunches.map((bunch) => bunch.place))];
  const named =
    where.length <= 3
      ? places.format(where)
      : `${where.slice(0, 3).join(", ")} e mais ${formatCount(where.length - 3)}`;
  const vehicles = bunches.reduce((sum, bunch) => sum + bunch.size, 0);
  const folded = `${formatCount(bunches.length)} comboios (${formatCount(vehicles)} veículos) perto de ${named}`;
  return [folded, ...rest.map((part) => part[0].toLowerCase() + part.slice(1))].join("; ");
}

export type RegionRow = {
  id: RegionId;
  agentId: string;
  name: string;
  state: SwarmState;
  awake: boolean;
  /** The regional agent's sentence, without its own name in front. */
  summary: string;
  corridors: { total: number; critico: number; atencao: number };
  linesWithFindings: number;
  /** GPS vehicles inside the region, by position. */
  vehicles: number;
  averageKmh: number | null;
  bands: Bands;
};

export function regionRows(swarm: Swarm | null, snapshot: TrafficSnapshot | null): RegionRow[] {
  const traffic = new Map<RegionId, { vehicles: number; sum: number; bands: Bands }>();
  for (const vehicle of snapshot?.vehicles ?? []) {
    if (!isMeasured(vehicle)) continue;
    const id = regionOf(vehicle.lat, vehicle.lng);
    let entry = traffic.get(id);
    if (!entry) {
      entry = { vehicles: 0, sum: 0, bands: emptyBands() };
      traffic.set(id, entry);
    }
    entry.vehicles++;
    entry.sum += vehicle.speedKmh;
    entry.bands[speedBand(vehicle.speedKmh)]++;
  }
  const index = swarm ? indexSwarm(swarm) : null;
  return REGIONS.map((region) => {
    const agentId = `regional:${region.id}`;
    const agent = index?.byId.get(agentId);
    const corridors = (index?.childrenOf.get(agentId) ?? []).filter(
      (child) => child.level === "rota",
    );
    let linesWithFindings = 0;
    for (const corridor of corridors) {
      for (const line of index?.childrenOf.get(corridor.id) ?? []) {
        if (line.level === "linha" && line.state !== "ok") linesWithFindings++;
      }
    }
    const entry = traffic.get(region.id);
    return {
      id: region.id,
      agentId,
      name: region.name,
      state: agent?.state ?? "ok",
      awake: agent?.awake ?? false,
      summary: agent ? stripSpeaker(agent.summary, region.name) : "",
      corridors: {
        total: corridors.length,
        critico: corridors.filter((corridor) => corridor.state === "critico").length,
        atencao: corridors.filter((corridor) => corridor.state === "atencao").length,
      },
      linesWithFindings,
      vehicles: entry?.vehicles ?? 0,
      averageKmh: entry?.vehicles ? entry.sum / entry.vehicles : null,
      bands: entry?.bands ?? emptyBands(),
    };
  });
}

/** A region's row in words: "312 veículos", "média de 18 km/h", "2 de 6 corredores em alerta"… */
export function regionFacts(row: RegionRow): string[] {
  const facts: string[] = [];
  facts.push(row.vehicles ? plural(row.vehicles, "veículo", "veículos") : "sem veículos com GPS");
  if (row.averageKmh !== null) facts.push(`média de ${formatKmhRounded(row.averageKmh)} km/h`);
  const { total, critico, atencao } = row.corridors;
  const flagged = critico + atencao;
  if (!total) facts.push("sem corredores");
  else if (flagged)
    facts.push(`${formatCount(flagged)} de ${formatCount(total)} corredores em alerta`);
  else facts.push(total === 1 ? "1 corredor fluindo" : `${formatCount(total)} corredores fluindo`);
  facts.push(
    row.linesWithFindings
      ? `${plural(row.linesWithFindings, "linha", "linhas")} com achados`
      : "nenhuma linha com achados",
  );
  return facts;
}

export type LineRow = {
  id: string;
  /** "Linha 474" */
  name: string;
  label: string;
  state: SwarmState;
  vehicles: number;
  /** Median speed of the line's GPS vehicles in this reading, as the line agent reads it. */
  medianKmh: number | null;
  /** What the line agent found, without the line's number in front. */
  finding: string;
  corridor: string | null;
};

const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** The lines whose agent found something (state above normal), worst first. */
export function lineRows(swarm: Swarm | null, snapshot: TrafficSnapshot | null): LineRow[] {
  if (!swarm) return [];
  const index = indexSwarm(swarm);
  const speeds = new Map<string, number[]>();
  for (const vehicle of snapshot?.vehicles ?? []) {
    if (!vehicle.line || !isMeasured(vehicle)) continue;
    const list = speeds.get(vehicle.line);
    if (list) list.push(vehicle.speedKmh);
    else speeds.set(vehicle.line, [vehicle.speedKmh]);
  }
  return swarm.agents
    .filter((agent) => agent.level === "linha" && agent.state !== "ok")
    .map((agent) => ({
      id: agent.id,
      name: agentName(agent),
      label: agent.label,
      state: agent.state,
      vehicles: agent.children,
      medianKmh: median(speeds.get(agent.label) ?? []),
      finding: condenseFinding(stripSpeaker(agent.summary, agent.label)),
      corridor: agent.parent ? (index.byId.get(agent.parent)?.label ?? null) : null,
    }))
    .sort(
      (a, b) =>
        SEVERITY[b.state] - SEVERITY[a.state] ||
        b.vehicles - a.vehicles ||
        a.label.localeCompare(b.label, "pt-BR", { numeric: true }),
    );
}

export type CorridorRow = {
  id: string;
  /** "Corredor Madureira" */
  name: string;
  state: SwarmState;
  awake: boolean;
  lines: number;
  linesWithFindings: number;
  region: string;
  /** The corridor agent's reading, without its name in front. */
  reading: string;
};

/** Every corridor, worst first: state, then lines with findings, then how busy it is. */
export function corridorRows(swarm: Swarm | null): CorridorRow[] {
  if (!swarm) return [];
  const index = indexSwarm(swarm);
  return swarm.agents
    .filter((agent) => agent.level === "rota")
    .map((agent) => {
      const lines = (index.childrenOf.get(agent.id) ?? []).filter(
        (child) => child.level === "linha",
      );
      return {
        id: agent.id,
        name: agent.label,
        state: agent.state,
        awake: agent.awake,
        lines: lines.length,
        linesWithFindings: lines.filter((line) => line.state !== "ok").length,
        region: agent.parent ? (index.byId.get(agent.parent)?.label ?? "") : "",
        reading: stripSpeaker(agent.summary, agent.label),
      };
    })
    .sort(
      (a, b) =>
        SEVERITY[b.state] - SEVERITY[a.state] ||
        b.linesWithFindings - a.linesWithFindings ||
        b.lines - a.lines ||
        a.name.localeCompare(b.name, "pt-BR"),
    );
}

export const FEED_FILTERS = ["todas", "relatorio", "consulta", "diretiva"] as const;
export type FeedFilter = (typeof FEED_FILTERS)[number];

/** This reading's messages of one kind (or all), most severe first, capped. */
export function feedOf(
  swarm: Swarm | null,
  filter: FeedFilter,
  max: number,
): { items: SwarmMessage[]; total: number } {
  const all = swarm?.messages ?? [];
  const matching = filter === "todas" ? all : all.filter((message) => message.kind === filter);
  return { items: matching.slice(0, max), total: matching.length };
}

/** "60 de 412", or "12" when nothing was cut. */
export function feedCount(shown: number, total: number): string {
  return shown < total ? `${formatCount(shown)} de ${formatCount(total)}` : formatCount(total);
}

/** The honesty note: who wrote this reading's reports. */
export function authorshipNote(authors: SwarmMetrics["authors"]): string {
  const simulated = authors.simulated ?? 0;
  if (simulated > 0 && authors.models === 0) {
    return `${plural(simulated, "relatório", "relatórios")} de uma simulação sem modelo e ${formatCount(authors.rules)} por regras, sobre o GPS ao vivo.`;
  }
  if (authors.models === 0) {
    return "Relatórios escritos por regras sobre o GPS ao vivo. Quando o modelo lê o enxame, reescreve só as linhas e as regiões.";
  }
  return `${plural(authors.models, "relatório escrito", "relatórios escritos")} por agentes LLM e ${formatCount(authors.rules)} por regras, sobre o GPS ao vivo.`;
}

/** What the live region says, only when the escalations above the vehicles change. */
export function announcement(metrics: SwarmMetrics): string {
  return `Enxame: ${plural(metrics.critical, "agente crítico", "agentes críticos")} e ${formatCount(metrics.attention)} em atenção acima dos veículos.`;
}

/** One point of the session's history: the few series worth a sparkline. */
export type Sample = {
  /** `snapshot.fetchedAt`, Unix seconds: one sample per GPS reading. */
  at: number;
  vehicles: number;
  averageKmh: number | null;
  slowShare: number | null;
  critical: number;
  attention: number;
  awake: number;
};

export function sampleOf(
  snapshot: TrafficSnapshot,
  city: CityMetrics,
  swarm: SwarmMetrics,
): Sample {
  return {
    at: snapshot.fetchedAt,
    vehicles: city.measured,
    averageKmh: city.averageKmh,
    slowShare: city.slowShare,
    critical: swarm.critical,
    attention: swarm.attention,
    awake: swarm.awake,
  };
}

/** The agent a message row picks: its sender. */
export function senderOf(swarm: Swarm, message: SwarmMessage): SwarmAgent | undefined {
  return indexSwarm(swarm).byId.get(message.from);
}
