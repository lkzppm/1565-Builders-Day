import type Anthropic from "@anthropic-ai/sdk";
import type { AgentId } from "./events";
import { MODEL, ROLES } from "./roles";

type RunnerParams = Parameters<Anthropic["beta"]["messages"]["toolRunner"]>[0];

export type RoleRun = {
  client: Anthropic;
  role: AgentId;
  system: string;
  tools: RunnerParams["tools"];
  messages: RunnerParams["messages"];
  signal: AbortSignal;
  /** Holds the role's final answer to a JSON schema. */
  format?: NonNullable<RunnerParams["output_config"]>["format"];
  /** Receives the role's reasoning summary and text as they stream. */
  onDelta?: (kind: "thinking" | "text", delta: string) => void;
};

/**
 * Runs one role's loop to its end and returns its last message. Every agent goes through here, so
 * they share the model, the refusal handling and the guard against truncated tool calls.
 */
export async function runRole({
  client,
  role,
  system,
  tools,
  messages,
  signal,
  format,
  onDelta,
}: RoleRun) {
  const runner = client.beta.messages.toolRunner(
    {
      model: MODEL,
      max_tokens: 64000,
      // Thinking is always on for this model; summaries are requested only when someone shows them.
      thinking: onDelta ? { type: "adaptive", display: "summarized" } : { type: "adaptive" },
      output_config: { effort: ROLES[role].effort, ...(format ? { format } : {}) },
      // If a safety classifier declines a turn, the API retries it on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      system,
      tools,
      messages,
      max_iterations: ROLES[role].maxIterations,
      stream: true,
    },
    { signal },
  );

  let last = null;
  for await (const turn of runner) {
    for await (const event of turn) {
      if (event.type !== "content_block_delta") continue;
      if (event.delta.type === "text_delta") onDelta?.("text", event.delta.text);
      if (event.delta.type === "thinking_delta") onDelta?.("thinking", event.delta.thinking);
    }
    const message = await turn.finalMessage();
    if (message.stop_reason === "refusal") throw new Error("O modelo recusou este pedido.");
    // A tool input cut off by the token limit can still parse: never let the runner execute it.
    if (
      message.stop_reason === "max_tokens" &&
      message.content.some((block) => block.type === "tool_use")
    ) {
      throw new Error("A resposta foi cortada no meio de uma chamada de ferramenta.");
    }
    last = message;
  }
  return last;
}
