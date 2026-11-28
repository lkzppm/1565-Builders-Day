import { LIMITS } from "./roles";

export type Admission = { ok: true; generation: number } | { ok: false; motivo: string };

/**
 * Keeps the exchange between analyst and reviewer finite within one run: a rejected proposal may
 * come back corrected a fixed number of times, and the run has a ceiling of reviews. Without it
 * the two agents could trade the same proposal back and forth for as long as the loop allows.
 */
export function proposalGate(limits = LIMITS) {
  let reviews = 0;
  // Rejected proposal id -> how many resubmissions its chain had used when it was rejected.
  const rejected = new Map<string, number>();

  return {
    /** Whether a submission may go to review. `corrects` is the rejected proposal it replaces. */
    admit(corrects: string | null): Admission {
      let generation = 0;
      if (corrects !== null) {
        const previous = rejected.get(corrects);
        if (previous === undefined) {
          return {
            ok: false,
            motivo: `Não há proposta reprovada com o id ${corrects}. Para uma proposta nova, envie reapresenta como null.`,
          };
        }
        generation = previous + 1;
        if (generation > limits.resubmissionsPerProposal) {
          return {
            ok: false,
            motivo:
              "Esta proposta já foi reapresentada e reprovada de novo. Desista dela e diga isso no resumo.",
          };
        }
      }
      if (reviews >= limits.reviewsPerRun) {
        return {
          ok: false,
          motivo: `Limite de ${limits.reviewsPerRun} propostas por análise atingido. Encerre com o resumo.`,
        };
      }
      reviews += 1;
      return { ok: true, generation };
    },
    reject(id: string, generation: number) {
      rejected.set(id, generation);
    },
  };
}
