import { BUNCH_M } from "@/lib/swarm/build-swarm";
import { agentName, indexSwarm, type SwarmIndex } from "@/lib/swarm/tree";
import type { Swarm, SwarmAgent, SwarmFinding, SwarmLevel } from "@/lib/swarm/types";
import {
  SLOW_KMH,
  type TrafficSnapshot,
  type Vehicle,
  type VehicleMode,
} from "@/lib/traffic/types";
import { formatCount, formatKmhRounded, formatShare, plural } from "./format";
import { stripSpeaker } from "./metrics";

// What is critical in the city right now, in an operator's words. The swarm's critical agents
// above the vehicle level (the "Críticos" count of the city strip) become one problem each: what
// is happening, why it matters, the numbers behind it and where it is. Pure, and written from the
// structured findings of the rules (lib/swarm/types.ts: SwarmFinding), never by parsing a summary.

/** One number of the evidence: "Em comboio" · "12 de 27". */
export type ProblemFact = { label: string; value: string };

/** A place the map pins. `label` is the pin's text; `text` is the row in the card's list. */
export type ProblemPlace = { lng: number; lat: number; label: string; text: string };

export type Problem = {
  /** The agent's id ("linha:483", "rota:lagoa-2954-1705"): stable while the problem lasts. */
  id: string;
  level: Exclude<SwarmLevel, "veiculo">;
  /** "Linha", "Corredor" or "Região". */
  kind: string;
  /** Where it sits in the city, short: "Zona Sul", "Corredor Bonsucesso · Zona Norte". */
  where: string;
  /** The headline: "Linha 483: comboio de 6 ônibus perto de Copacabana". */
  title: string;
  /** A second line under the title, such as the line's terminals. Null when there is none. */
  subtitle: string | null;
  /** One or two plain sentences: what is happening and why it matters to who is waiting. */
  body: string;
  /** Up to three numbers. */
  facts: ProblemFact[];
  /** Where the map pins it: at least one place. */
  places: ProblemPlace[];
  /** The points the camera fits, as [lng, lat]: at least one. */
  frame: [number, number][];
  /** What the rule suggests, saying that nothing was sent to the operation. Null: no suggestion. */
  suggestion: string | null;
  /** A ready question about this problem for the analyst agent. */
  question: string;
  /** Who wrote the agent's report: "regra" or "llm:<model>". */
  author: string;
};

/**
 * The critical problems of one reading, most important first: regions, then corridors, then lines,
 * each level by how much it affects. One per critical agent above the vehicle level, so the count
 * matches the city strip's "Críticos".
 */
export function cityProblems(swarm: Swarm | null, snapshot: TrafficSnapshot | null): Problem[] {
  if (!swarm) return [];
  const context = contextOf(swarm, snapshot);
  const ranked: { problem: Problem; weight: number[] }[] = [];
  for (const agent of swarm.agents) {
    if (agent.level === "veiculo" || agent.state !== "critico") continue;
    ranked.push(problemOf(agent, agent.level, context));
  }
  ranked.sort(
    (a, b) =>
      LEVEL_ORDER[a.problem.level] - LEVEL_ORDER[b.problem.level] ||
      compareWeights(a.weight, b.weight) ||
      compareIds(a.problem.id, b.problem.id),
  );
  return ranked.map((item) => item.problem);
}

type Level = Problem["level"];
type Context = {
  index: SwarmIndex;
  /** Snapshot vehicles by `Vehicle.id`. */
  vehicles: Map<string, Vehicle>;
  /** A line's terminals by its number, from the first vehicle that has them. */
  lineNames: Map<string, string>;
};
type Ranked = { problem: Problem; weight: number[] };

const LEVEL_ORDER: Record<Level, number> = { regional: 0, rota: 1, linha: 2 };
const KIND: Record<Level, string> = { regional: "Região", rota: "Corredor", linha: "Linha" };
const CITY = "Rio de Janeiro";
const MAX_PLACES = 6;
const MAX_LINES_NAMED = 8;
const ASK = "Confira nos dados ao vivo, diga a causa mais provável e proponha o que fazer.";

const compareIds = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Heaviest first: the first weight that differs decides. */
function compareWeights(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (b[i] ?? 0) - (a[i] ?? 0);
    if (diff) return diff;
  }
  return 0;
}
const capitalize = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

function contextOf(swarm: Swarm, snapshot: TrafficSnapshot | null): Context {
  const vehicles = new Map<string, Vehicle>();
  const lineNames = new Map<string, string>();
  for (const vehicle of snapshot?.vehicles ?? []) {
    vehicles.set(vehicle.id, vehicle);
    if (vehicle.line && vehicle.lineName && !lineNames.has(vehicle.line)) {
      lineNames.set(vehicle.line, vehicle.lineName);
    }
  }
  return { index: indexSwarm(swarm), vehicles, lineNames };
}

/** "6 ônibus", "1 veículo": buses are "ônibus" in both numbers; anything else a "veículo". */
const vehicleCount = (value: number, mode: VehicleMode | null) =>
  mode === "onibus" ? plural(value, "ônibus", "ônibus") : plural(value, "veículo", "veículos");
const vehicleNoun = (mode: VehicleMode | null) => (mode === "onibus" ? "ônibus" : "veículo");

/** Where a vehicle is: the snapshot's fix, else the agent riding it. */
function positionOf(id: string, context: Context): [number, number] | null {
  const vehicle = context.vehicles.get(id);
  if (vehicle) return [vehicle.lng, vehicle.lat];
  const agent = context.index.byVehicle.get(id);
  return agent ? [agent.lng, agent.lat] : null;
}

function parentOf(agent: SwarmAgent, context: Context): SwarmAgent | undefined {
  return agent.parent ? context.index.byId.get(agent.parent) : undefined;
}

function whereOf(agent: SwarmAgent, context: Context): string {
  const chain: string[] = [];
  for (let at = parentOf(agent, context), depth = 0; at && depth < 4; depth++) {
    chain.push(at.label);
    at = parentOf(at, context);
  }
  return chain.length ? chain.join(" · ") : CITY;
}

function problemOf(agent: SwarmAgent, level: Level, context: Context): Ranked {
  const findings = agent.findings ?? [];
  const base = {
    id: agent.id,
    level,
    kind: KIND[level],
    where: level === "regional" ? CITY : whereOf(agent, context),
    author: agent.author,
  };
  if (level === "linha") {
    const bunches = findings.filter(isBunch);
    const slow = findings.find(isSlowLine);
    if (bunches.length || slow) return lineProblem(agent, base, bunches, slow, context);
  }
  if (level === "rota") {
    const slow = findings.find(isSlowCorridor);
    if (slow) return corridorProblem(agent, base, slow);
  }
  if (level === "regional") {
    const region = findings.find(isRegion);
    if (region) return regionProblem(agent, base, region, context);
  }
  return fallbackProblem(agent, base);
}

type Base = Pick<Problem, "id" | "level" | "kind" | "where" | "author">;
type Bunch = Extract<SwarmFinding, { kind: "comboio" }>;
type SlowLine = Extract<SwarmFinding, { kind: "linha_lenta" }>;
type SlowCorridor = Extract<SwarmFinding, { kind: "corredor_lento" }>;
type Region = Extract<SwarmFinding, { kind: "regiao" }>;
const isBunch = (finding: SwarmFinding): finding is Bunch => finding.kind === "comboio";
const isSlowLine = (finding: SwarmFinding): finding is SlowLine => finding.kind === "linha_lenta";
const isSlowCorridor = (finding: SwarmFinding): finding is SlowCorridor =>
  finding.kind === "corredor_lento";
const isRegion = (finding: SwarmFinding): finding is Region => finding.kind === "regiao";

function lineProblem(
  agent: SwarmAgent,
  base: Base,
  found: Bunch[],
  slow: SlowLine | undefined,
  context: Context,
): Ranked {
  const { mode } = agent;
  const name = agentName(agent);
  // "a linha 483", "o metrô L1": the line as the subject of a sentence.
  const subject = mode === "metro" ? `o metrô ${agent.label}` : `a linha ${agent.label}`;
  const lineName = context.lineNames.get(agent.label) ?? null;
  const named = `${capitalize(subject)}${lineName ? ` (${lineName})` : ""}`;
  const own = [agent.lng, agent.lat] as [number, number];
  const bunches = [...found].sort((a, b) => b.vehicles.length - a.vehicles.length);
  const inBunches = bunches.reduce((sum, bunch) => sum + bunch.vehicles.length, 0);
  const total = Math.max(agent.children, inBunches);
  const median = slow ? `${formatKmhRounded(slow.medianKmh)} km/h` : "";
  const slowSentence = slow
    ? `A linha toda está lenta: metade dos ${vehicleCount(slow.vehicles, mode)} anda a ${median} ou menos.`
    : "";

  if (!bunches.length && slow) {
    const frame: [number, number][] = [own];
    for (const child of context.index.childrenOf.get(agent.id) ?? []) {
      const at = child.vehicleId ? positionOf(child.vehicleId, context) : null;
      if (at) frame.push(at);
    }
    return {
      problem: {
        ...base,
        title: `${name} lenta: mediana de ${median}`,
        subtitle: lineName,
        body: `${slowSentence} Cada viagem demora mais, e quem espera no ponto também.`,
        facts: [
          { label: "Mediana da linha", value: median },
          {
            label: mode === "onibus" ? "Ônibus com GPS" : "Veículos com GPS",
            value: formatCount(slow.vehicles),
          },
          { label: "Lenta abaixo de", value: `${formatCount(SLOW_KMH)} km/h` },
        ],
        places: [
          {
            lng: agent.lng,
            lat: agent.lat,
            label: `${name} · ${median}`,
            text: `Mediana de ${median} em ${vehicleCount(slow.vehicles, mode)}`,
          },
        ],
        frame,
        suggestion: null,
        question: `${named} está lenta, com mediana de ${median}, nesta leitura do GPS. ${ASK}`,
      },
      weight: [0, 0, 1],
    };
  }

  const biggest = bunches[0];
  const size = biggest.vehicles.length;
  const near = `perto de ${biggest.place}`;
  const phrase =
    bunches.length === 1
      ? `comboio de ${vehicleCount(size, mode)} ${near}`
      : bunches.every((bunch) => bunch.vehicles.length === size)
        ? `${formatCount(bunches.length)} comboios de ${vehicleCount(size, mode)}`
        : `${formatCount(bunches.length)} comboios, o maior com ${vehicleCount(size, mode)} ${near}`;
  const together =
    bunches.length === 1
      ? `${vehicleCount(size, mode)} da linha andam juntos,`
      : `${formatCount(inBunches)} dos ${vehicleCount(total, mode)} da linha andam em comboio, em ${plural(bunches.length, "lugar", "lugares")}:`;
  const body = [
    `${together} a menos de ${formatCount(BUNCH_M)} m um do outro e no mesmo sentido.`,
    "Eles chegam juntos ao ponto e deixam um intervalo maior atrás: quem chega depois espera mais.",
    slowSentence,
  ]
    .filter(Boolean)
    .join(" ");

  const frame: [number, number][] = [];
  for (const bunch of bunches) {
    frame.push([bunch.lng, bunch.lat]);
    for (const id of bunch.vehicles) {
      const at = positionOf(id, context);
      if (at) frame.push(at);
    }
  }
  const noun = vehicleNoun(mode);
  return {
    problem: {
      ...base,
      title: slow ? `${name} lenta, com ${phrase}` : `${name}: ${phrase}`,
      subtitle: lineName,
      body,
      facts: [
        { label: "Em comboio", value: `${formatCount(inBunches)} de ${formatCount(total)}` },
        { label: "Comboios", value: formatCount(bunches.length) },
        slow
          ? { label: "Mediana da linha", value: median }
          : { label: "Maior comboio", value: vehicleCount(size, mode) },
      ],
      places: bunches.slice(0, MAX_PLACES).map((bunch) => ({
        lng: bunch.lng,
        lat: bunch.lat,
        label: `Comboio · ${vehicleCount(bunch.vehicles.length, mode)}`,
        text: `Perto de ${bunch.place} · ${vehicleCount(bunch.vehicles.length, mode)}`,
      })),
      frame,
      suggestion: `Sugestão da regra: segurar no ponto, por até 3 min, o último ${noun} ${bunches.length === 1 ? "do comboio" : "de cada comboio"}, para o intervalo atrás dele fechar. Nada foi enviado à operação.`,
      question: slow
        ? `${named} está lenta, com ${phrase}, nesta leitura do GPS. ${ASK}`
        : `${named} tem ${phrase} nesta leitura do GPS. ${ASK}`,
    },
    weight: [size, inBunches, slow ? 1 : 0],
  };
}

function corridorProblem(agent: SwarmAgent, base: Base, found: SlowCorridor): Ranked {
  const share = formatShare(found.share);
  const lines = found.slowLines.length;
  const named = found.slowLines.slice(0, MAX_LINES_NAMED).join(", ");
  const more = lines - MAX_LINES_NAMED;
  const [west, south, east, north] = found.bounds;
  const region = base.where === CITY ? "" : ` (${base.where})`;
  const limit = `${formatCount(SLOW_KMH)} km/h`;
  return {
    problem: {
      ...base,
      title: `${agent.label} travado`,
      subtitle: null,
      body: `${formatCount(found.slow)} dos ${plural(found.vehicles, "veículo", "veículos")} neste trecho ${found.slow === 1 ? "anda" : "andam"} abaixo de ${limit}, em ${plural(lines, "linha", "linhas diferentes")}. Quando várias linhas ficam lentas no mesmo lugar, o sinal é de problema na via, não na operação de uma linha.`,
      facts: [
        { label: "Lentos", value: share },
        { label: "Linhas lentas", value: `${formatCount(lines)} de ${formatCount(found.lines)}` },
        { label: "Veículos no trecho", value: formatCount(found.vehicles) },
      ],
      places: [
        {
          lng: agent.lng,
          lat: agent.lat,
          label: `${agent.label} · ${share} lentos`,
          text: `Linhas lentas: ${named}${more > 0 ? ` e mais ${formatCount(more)}` : ""}`,
        },
      ],
      frame: [
        [west, south],
        [east, north],
      ],
      suggestion: null,
      question: `O ${agent.label}${region} tem ${share} dos veículos abaixo de ${limit}, em ${plural(lines, "linha", "linhas")}, nesta leitura do GPS. ${ASK}`,
    },
    weight: [found.slow, found.share],
  };
}

function regionProblem(agent: SwarmAgent, base: Base, found: Region, context: Context): Ranked {
  const { corridors, critical, attention, alertLines } = found;
  const stuck = plural(critical, "corredor travado", "corredores travados");
  const counted =
    corridors === 1
      ? `O único corredor acompanhado na região ${critical ? "está travado" : "está em atenção"}.`
      : `Dos ${formatCount(corridors)} corredores acompanhados na região, ${formatCount(critical)} ${critical === 1 ? "está travado" : "estão travados"}${attention ? ` e ${formatCount(attention)} ${attention === 1 ? "está" : "estão"} em atenção` : ""}.`;
  const affected = alertLines
    ? ` ${plural(alertLines, "linha", "linhas")} da região ${alertLines === 1 ? "tem" : "têm"} comboio ou lentidão.`
    : "";
  const places: ProblemPlace[] = [];
  for (const child of context.index.childrenOf.get(agent.id) ?? []) {
    if (child.level !== "rota" || child.state !== "critico") continue;
    const slow = child.findings?.find(isSlowCorridor);
    places.push({
      lng: child.lng,
      lat: child.lat,
      label: child.label,
      text: slow ? `${child.label} · ${formatShare(slow.share)} lentos` : child.label,
    });
  }
  if (!places.length) {
    places.push({ lng: agent.lng, lat: agent.lat, label: agent.label, text: agent.label });
  }
  // "a Zona Norte", "o Centro".
  const article = agent.id === "regional:centro" ? "O" : "A";
  return {
    problem: {
      ...base,
      title: `${agent.label}: ${stuck}`,
      subtitle: null,
      body: counted + affected,
      facts: [
        {
          label: "Corredores travados",
          value: `${formatCount(critical)} de ${formatCount(corridors)}`,
        },
        { label: "Em atenção", value: formatCount(attention) },
        { label: "Linhas com problema", value: formatCount(alertLines) },
      ],
      places,
      frame: [
        ...places.map((place): [number, number] => [place.lng, place.lat]),
        [agent.lng, agent.lat],
      ],
      suggestion: null,
      question: `${article} ${agent.label} tem ${stuck}${attention ? ` e ${formatCount(attention)} em atenção` : ""} nesta leitura do GPS. ${ASK}`,
    },
    weight: [critical, attention, alertLines],
  };
}

/** A critical agent with no structured evidence (a model-written report): its own words. */
function fallbackProblem(agent: SwarmAgent, base: Base): Ranked {
  const name = agentName(agent);
  const body = stripSpeaker(agent.summary, agent.label);
  return {
    problem: {
      ...base,
      title: name,
      subtitle: null,
      body,
      facts: [],
      places: [{ lng: agent.lng, lat: agent.lat, label: name, text: name }],
      frame: [[agent.lng, agent.lat]],
      suggestion: null,
      question: `${name} está em estado crítico nesta leitura do GPS${body ? `: "${body}"` : ""}. ${ASK}`,
    },
    weight: [],
  };
}
