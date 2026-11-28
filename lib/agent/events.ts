// What the agent route streams to the page, one JSON object per line. Shared by server and client.

export type MapHighlight = { lng: number; lat: number; label: string };

/** The agents of this app. What each one answers for is in roles.ts. */
export type AgentId = "analista" | "revisor";

/** nao_revisada: the reviewer could not finish, so the operator is told the check did not happen. */
export type Verdict = "confirmada" | "ressalva" | "reprovada" | "nao_revisada";

export type Review = { parecer: Verdict; justificativa: string };

/** What the analyst submits. It becomes a Proposal only after the reviewer has seen it. */
export type ProposalDraft = {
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

export type Proposal = ProposalDraft & { id: string; revisao: Review };

export type AgentEvent =
  // First event of a scripted run (AGENT_MODE=mock, lib/agent/mock.ts): the page labels the turn.
  | { type: "simulated" }
  | { type: "thinking"; delta: string }
  | { type: "text"; delta: string }
  | { type: "tool_start"; id: string; agent: AgentId; name: string; input: unknown }
  | { type: "tool_end"; id: string; summary: string }
  | { type: "map"; highlights: MapHighlight[] }
  // Every verdict, rejected ones included: the trail shows what never reached the operator.
  | { type: "review"; id: string; titulo: string; revisao: Review }
  // Only proposals the reviewer let through.
  | { type: "proposal"; proposal: Proposal }
  | { type: "error"; message: string }
  | { type: "done" };

export const PROPOSAL_TYPES = {
  reforco_de_frota: "Reforço de frota",
  agente_de_transito: "Agente de trânsito",
  ajuste_de_intervalo: "Ajuste de intervalo",
  comunicado: "Comunicado ao passageiro",
} as const satisfies Record<Proposal["tipo"], string>;

export const VERDICTS = {
  confirmada: "Confirmada pelo revisor",
  ressalva: "Ressalva do revisor",
  reprovada: "Reprovada pelo revisor",
  nao_revisada: "Sem revisão",
} as const satisfies Record<Verdict, string>;

export const TOOL_LABELS: Record<string, string> = {
  panorama_da_cidade: "Lendo o panorama da cidade",
  pontos_de_lentidao: "Procurando pontos de lentidão",
  situacao_das_linhas: "Comparando as linhas",
  detalhe_da_linha: "Abrindo uma linha",
  alocacao_de_recursos: "Comparando frota e população",
  mostrar_no_mapa: "Marcando no mapa",
  propor_acao: "Enviando uma decisão ao revisor",
};
