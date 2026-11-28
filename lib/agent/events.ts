// What the agent route streams to the page, one JSON object per line. Shared by server and client.

export type MapHighlight = { lng: number; lat: number; label: string };

export type Proposal = {
  id: string;
  tipo: "reforco_de_frota" | "agente_de_transito" | "ajuste_de_intervalo" | "comunicado";
  prioridade: "alta" | "media" | "baixa";
  titulo: string;
  local: string;
  linhas: string[];
  acao: string;
  evidencia: string;
  lng: number | null;
  lat: number | null;
};

export type AgentEvent =
  | { type: "thinking"; delta: string }
  | { type: "text"; delta: string }
  | { type: "tool_start"; id: string; name: string; input: unknown }
  | { type: "tool_end"; id: string; summary: string }
  | { type: "map"; highlights: MapHighlight[] }
  | { type: "proposal"; proposal: Proposal }
  | { type: "error"; message: string }
  | { type: "done" };

export const PROPOSAL_TYPES = {
  reforco_de_frota: "Reforço de frota",
  agente_de_transito: "Agente de trânsito",
  ajuste_de_intervalo: "Ajuste de intervalo",
  comunicado: "Comunicado ao passageiro",
} as const satisfies Record<Proposal["tipo"], string>;

export const TOOL_LABELS: Record<string, string> = {
  panorama_da_cidade: "Lendo o panorama da cidade",
  pontos_de_lentidao: "Procurando pontos de lentidão",
  situacao_das_linhas: "Comparando as linhas",
  detalhe_da_linha: "Abrindo uma linha",
  mostrar_no_mapa: "Marcando no mapa",
  propor_acao: "Registrando uma proposta",
};
