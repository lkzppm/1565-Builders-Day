import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { ProposalDraft, Review } from "./events";
import { REVIEWER_PROMPT } from "./prompt";
import { runRole } from "./run";
import { readTools, type ToolContext } from "./tools";
import { NOT_REVIEWED, parseVerdict, VerdictSchema } from "./verdict";

type ReviewRun = Pick<ToolContext, "emit" | "read"> & {
  client: Anthropic;
  id: string;
  draft: ProposalDraft;
  signal: AbortSignal;
};

/**
 * The reviewer's whole job: one proposal in, one verdict out. It gets the proposal alone, without
 * the analyst's reasoning, and the same read-only tools over the same reading of the fleet, so its
 * check is a second look at the data and not a second opinion on the argument.
 */
export async function reviewProposal({
  client,
  id,
  draft,
  emit,
  read,
  signal,
}: ReviewRun): Promise<Review> {
  try {
    const message = await runRole({
      client,
      role: "revisor",
      system: REVIEWER_PROMPT,
      tools: readTools({ agent: "revisor", scope: `revisor-${id.slice(0, 8)}`, emit, read }),
      messages: [
        {
          role: "user",
          content: `Proposta do analista para revisão:\n\n${JSON.stringify(draft, null, 2)}`,
        },
      ],
      format: betaZodOutputFormat(VerdictSchema),
      signal,
    });
    const text = (message?.content ?? [])
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("");
    return parseVerdict(text) ?? NOT_REVIEWED;
  } catch (error) {
    // The operator stopped the run: end it, don't report a failed review.
    if (signal.aborted) throw error;
    console.error("review failed", error);
    return NOT_REVIEWED;
  }
}
