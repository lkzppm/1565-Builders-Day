import type { VehicleMode } from "@/lib/traffic/types";

// The agent tree as the map draws it. It mirrors the contracts of the team's engine
// (engine/types.ts and docs/agents/TEMPLATE.md on the engine branches): four levels, every agent
// talks only to its superior and its subordinates, a report (relatório) goes up, a query
// (consulta) or a directive (diretiva) comes down. Ids and states use the engine's own strings so
// its `Relatorio` objects can be mapped onto this without a rename.

/** Bottom to top. "veiculo" is the engine's "onibus" level, widened to metro trains. */
export const SWARM_LEVELS = ["veiculo", "linha", "rota", "regional"] as const;
export type SwarmLevel = (typeof SWARM_LEVELS)[number];

/** The engine's `Estado`. */
export type SwarmState = "ok" | "atencao" | "critico";

/**
 * What a rule measured to reach an agent's state: the evidence behind its `summary`, kept as
 * numbers and places so a screen can explain it in plain words and point at it on the map. A
 * finding is a candidate read from the GPS, not a fact confirmed by the SMTR.
 */
export type SwarmFinding =
  | {
      /** Vehicles of one line and direction running together (build-swarm.ts: BUNCH_M). */
      kind: "comboio";
      /** The neighborhood it is near, as the summary names it. */
      place: string;
      /** A real position inside the bunch: the member nearest to its middle. */
      lng: number;
      lat: number;
      /** The `Vehicle.id` of each member. */
      vehicles: string[];
    }
  | {
      /** A line whose measured vehicles have a median speed under SLOW_KMH. */
      kind: "linha_lenta";
      medianKmh: number;
      /** How many measured vehicles the median was taken over. */
      vehicles: number;
    }
  | {
      /** A corridor where the slow vehicles belong to two lines or more: the slowness is the road's. */
      kind: "corredor_lento";
      /** Share of the corridor's vehicles under SLOW_KMH, 0 to 1. */
      share: number;
      slow: number;
      vehicles: number;
      /** Distinct lines crossing the corridor in this reading. */
      lines: number;
      /** The lines with a slow vehicle there, sorted. */
      slowLines: string[];
      /** What the corridor's vehicles cover: west, south, east, north. */
      bounds: [west: number, south: number, east: number, north: number];
    }
  | {
      /** A region counted by its corridors. */
      kind: "regiao";
      corridors: number;
      critical: number;
      attention: number;
      /** Lines of the region with a finding of their own. */
      alertLines: number;
    };

export type SwarmAgent = {
  /** Engine-style: "onibus:B27231", "metro:L1-3", "linha:474", "rota:madureira", "regional:zona-norte". */
  id: string;
  level: SwarmLevel;
  /** The superior this agent reports to. Null only for a regional agent. */
  parent: string | null;
  /** Short pt-BR name drawn beside the character: "474", "Corredor Madureira", "Zona Norte". */
  label: string;
  /** Where the character stands. A "veiculo" agent rides its vehicle (see `vehicleId`). */
  lng: number;
  lat: number;
  state: SwarmState;
  /**
   * A trigger fired this tick, so this agent has something to say. A sleeping agent sent nothing:
   * in the engine a scope without a trigger does not call the model either.
   */
  awake: boolean;
  /** One pt-BR sentence, the `resumo` of its report. */
  summary: string;
  /** Who wrote the report: "regra" for a rule in code, "llm:<model id>" for a model. */
  author: string;
  mode: VehicleMode | null;
  /** For a "veiculo" agent, the `Vehicle.id` it rides. */
  vehicleId: string | null;
  /** How many direct subordinates it has. */
  children: number;
  /** The evidence behind `state` and `summary`. Absent or empty: nothing was found. */
  findings?: SwarmFinding[];
};

export type SwarmMessage = {
  id: string;
  /** A relatorio goes up, from an agent to its superior. A consulta and a diretiva come down. */
  kind: "relatorio" | "consulta" | "diretiva";
  from: string;
  to: string;
  /** pt-BR, one sentence. */
  text: string;
  state: SwarmState;
};

export type Swarm = {
  /** Unix seconds of the GPS reading this tree was computed from. */
  tick: number;
  agents: SwarmAgent[];
  messages: SwarmMessage[];
};
