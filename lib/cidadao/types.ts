// The contract of the phone spec (spec/07-celular.md). Plano, Opcao and Perna mirror
// engine/rota/plan.ts name for name (that module wins), so the engine's planner can replace the
// light one that runs in the browser without the screen changing. Fields marked "added" are sent
// only by the light planner.

/** A place the passenger is at or is going to. */
export type Place = {
  lng: number;
  lat: number;
  /** What the field shows: "Minha localização", a place picked from the search, "Ponto no mapa". */
  label: string;
  source: "gps" | "typed" | "map";
  /** Only for "gps". */
  accuracyM?: number;
  /** Unix seconds. */
  at: number;
};

export type LocationState =
  | { state: "off" } // never asked
  | { state: "asking" }
  | { state: "live"; place: Place }
  | { state: "denied" }
  | { state: "unavailable" } // no API, no HTTPS, or timed out
  | { state: "outside"; place: Place }; // outside the Rio box

export type FonteEspera = "veiculo_observado" | "intervalo_observado" | "intervalo_planejado";

export interface Perna {
  tipo: "a_pe" | "onibus";
  /** A stop id in the engine. The light planner has no stops: it sends "lat,lon" here. */
  de: string;
  /** "Sua localização", "Perto de Botafogo", the destination's label. */
  de_nome: string;
  para: string;
  para_nome: string;
  /** ISO 8601. */
  inicio: string;
  fim: string;
  duracao_s: number;
  /** Only "a_pe": straight-line meters. */
  metros?: number;
  /** Only "onibus": the line's number ("474"), the value the map's `line` prop takes. */
  servico?: string;
  shape?: string;
  /** The terminal this direction heads to. */
  destino?: string;
  /** The tracked vehicle to board; null when the wait is estimated from an interval. */
  id_veiculo?: string | null;
  fonte_espera?: FonteEspera;
  espera_s?: number;
  /** The interval behind an estimated wait, in seconds. */
  intervalo_s?: number | null;
  veiculo?: { lat: number; lon: number; idade_s: number; pontos_ate_embarque: number } | null;
  /** "tracado-velocidade-v0" for the light planner. */
  metodo_eta?: string;
  /** Added: [lng, lat] points in travel order: the ridden stretch, or the two ends of a walk. */
  tracado?: [number, number][];
  /**
   * Added, only "onibus" (any ride): what is ridden, to color the stretch on the map. A metro ride
   * keeps tipo "onibus" so the engine's contract holds, with servico "L1", "L2" or "L4".
   */
  modo?: "onibus" | "brt" | "metro";
}

export interface Opcao {
  /** ISO 8601 and Unix seconds. */
  chegada: string;
  chegada_s: number;
  duracao_s: number;
  espera_s: number;
  embarcado_s: number;
  caminhada_s: number;
  baldeacoes: number;
  linhas: string[];
  /** True when every bus leg has a tracked vehicle. */
  observado: boolean;
  confianca: "alta" | "media" | "baixa";
  pernas: Perna[];
  explicacao: string;
  alertas: string[];
  /** Added: stable across readings for the same lines and directions, e.g. "474:0" or "415:1+474:0". */
  id?: string;
}

type Ponta = {
  entrada: { lat: number; lon: number };
  pontos: { stop: string; nome: string; m: number }[];
};

export interface Plano {
  /** ISO 8601 of the instant planned for. */
  tick: string;
  origem: Ponta;
  destino: Ponta;
  /** Up to three, earliest arrival first. */
  opcoes: Opcao[];
  /** What to tell the passenger when there is little or nothing to offer. */
  avisos: string[];
  diag: {
    shapes_origem: number;
    shapes_destino: number;
    diretas: number;
    com_baldeacao: number;
    ms: number;
  };
}

/** Up to three ways from one place to another, leaving at `now` (Unix seconds). */
export type Planner = (from: Place, to: Place, now: number) => Promise<Plano>;

/**
 * "Perto de você": one line and direction that passes near the passenger and its next vehicle.
 * id_veiculo, feita_em, chegada and metodo are the Eta fields of engine/types.ts.
 */
export type Chegada = {
  linha: string;
  modo: "onibus" | "brt";
  /** The terminal this direction heads to, when it can be told. */
  destino: string | null;
  /** Straight-line meters on foot to the closest place of the planned path. */
  metros: number;
  /** That place: where to wait. */
  lng: number;
  lat: number;
  id_veiculo: string;
  /** Unix seconds: when the estimate was made, and the arrival it gives. */
  feita_em: number;
  chegada: number;
  metodo: "tracado-velocidade-v0";
};
