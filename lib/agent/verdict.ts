import { z } from "zod";
import type { Review } from "./events";

/** The reviewer's final answer. The model is held to this shape (structured output). */
export const VerdictSchema = z.object({
  parecer: z.enum(["confirmada", "ressalva", "reprovada"]),
  justificativa: z
    .string()
    .describe(
      "Duas ou três frases, até uns 350 caracteres, para um cartão pequeno: se os números conferem e a ressalva que mais pesa, com o número que a sustenta.",
    ),
});

/** What the operator sees when the review did not happen: said plainly, never passed off as a pass. */
export const NOT_REVIEWED: Review = {
  parecer: "nao_revisada",
  justificativa:
    "O revisor não concluiu a conferência desta proposta. Confira a evidência antes de decidir.",
};

/** Reads the reviewer's final text. Null when it is not a verdict (cut off, refused, off-schema). */
export function parseVerdict(text: string): Review | null {
  try {
    const parsed = VerdictSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
