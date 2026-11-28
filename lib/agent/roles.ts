import type { AgentId } from "./events";

// Who the agents are and what each one answers for. One mandate per role and a fixed order of
// authority (data, then reviewer, then operator: spelled out to the models in prompt.ts), so two
// agents never hold the same decision and a disagreement always has an owner.

export type Role = {
  /** Shown in the panel, pt-BR. */
  label: string;
  mandate: string;
  effort: "low" | "medium" | "high";
  /** Model calls the role may make in one run. */
  maxIterations: number;
};

export const MODEL = "claude-opus-5-5";

export const ROLES = {
  analista: {
    label: "Analista",
    mandate: "Investiga a frota e propõe ações com evidência.",
    effort: "medium",
    maxIterations: 16,
  },
  revisor: {
    label: "Revisor",
    mandate: "Confere cada proposta nos dados antes de ela chegar ao operador.",
    // A narrow check over a handful of queries: depth here only adds waiting.
    effort: "low",
    maxIterations: 6,
  },
} as const satisfies Record<AgentId, Role>;

/** Bounds on the exchange between the two agents within one run (enforced in gate.ts). */
export const LIMITS = {
  /** Proposals sent to review, resubmissions included. */
  reviewsPerRun: 8,
  /** Times a rejected proposal may come back corrected. */
  resubmissionsPerProposal: 1,
};
