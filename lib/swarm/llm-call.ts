import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { MODEL } from "@/lib/agent/roles";

// One structured call for one swarm agent: a brief in, a schema-checked read out, with the tokens
// and the time it took, so a run of hundreds of agents can be priced and timed.

export type CallUsage = { input: number; output: number; cacheRead: number; cacheWrite: number };

export type ModelCall<T> = { parsed: T | null; usage: CallUsage; ms: number; model: string };

export type StructuredCall<S extends z.ZodObject> = {
  system: string;
  content: string;
  schema: S;
  effort: "low" | "medium" | "high";
  signal?: AbortSignal;
};

export async function callStructured<S extends z.ZodObject>(
  client: Anthropic,
  { system, content, schema, effort, signal }: StructuredCall<S>,
): Promise<ModelCall<z.infer<S>>> {
  const started = performance.now();
  const message = await client.beta.messages.parse(
    {
      model: MODEL,
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      output_config: { effort, format: betaZodOutputFormat(schema) },
      // If a safety classifier declines, the API retries on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content }],
    },
    { signal },
  );
  if (message.stop_reason === "refusal") throw new Error("O modelo recusou este pedido.");
  return {
    parsed: (message.parsed_output ?? null) as z.infer<S> | null,
    usage: {
      input: message.usage.input_tokens,
      output: message.usage.output_tokens,
      cacheRead: message.usage.cache_read_input_tokens ?? 0,
      cacheWrite: message.usage.cache_creation_input_tokens ?? 0,
    },
    ms: performance.now() - started,
    model: message.model,
  };
}

/** Claude Opus 5.5, US$ per million tokens (thinking is billed as output). */
export const PRICE = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 };

export function costUsd(usage: CallUsage, price = PRICE): number {
  return (
    (usage.input * price.input +
      usage.output * price.output +
      usage.cacheRead * price.cacheRead +
      usage.cacheWrite * price.cacheWrite) /
    1_000_000
  );
}
