import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { AgentEvent } from "@/lib/agent/events";
import { SYSTEM_PROMPT } from "@/lib/agent/prompt";
import { trafficTools } from "@/lib/agent/tools";

// An agent turn makes several model calls; the default function limit would cut it off.
export const maxDuration = 300;

const Body = z.object({
  // Plain-text turns only: tool calls are not replayed, the agent re-reads live data each run.
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) }))
    .min(1)
    .max(20),
});

export async function POST(request: Request) {
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Pedido inválido." }, { status: 400 });
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    return Response.json(
      { error: "Falta ANTHROPIC_API_KEY em .env.local: o agente não pode rodar." },
      { status: 503 },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (event: AgentEvent) => {
        if (open) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        await runAgent(body.data.messages, emit, request.signal);
      } catch (error) {
        emit({ type: "error", message: describe(error) });
      }
      emit({ type: "done" });
      open = false;
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

async function runAgent(
  messages: z.infer<typeof Body>["messages"],
  emit: (event: AgentEvent) => void,
  signal: AbortSignal,
) {
  const client = new Anthropic();
  const runner = client.beta.messages.toolRunner(
    {
      model: "claude-opus-5-5",
      max_tokens: 64000,
      // Thinking is always on for this model; summaries let the page show the reasoning.
      thinking: { type: "adaptive", display: "summarized" },
      output_config: { effort: "medium" },
      // If a safety classifier declines a turn, the API retries it on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      system: SYSTEM_PROMPT,
      tools: trafficTools(emit),
      messages,
      max_iterations: 16,
      stream: true,
    },
    { signal },
  );

  for await (const turn of runner) {
    for await (const event of turn) {
      if (event.type !== "content_block_delta") continue;
      if (event.delta.type === "text_delta") emit({ type: "text", delta: event.delta.text });
      if (event.delta.type === "thinking_delta") {
        emit({ type: "thinking", delta: event.delta.thinking });
      }
    }
    const message = await turn.finalMessage();
    if (message.stop_reason === "refusal") {
      emit({ type: "error", message: "O modelo recusou este pedido." });
      return;
    }
    // A tool input cut off by the token limit can still parse: never let the runner execute it.
    if (
      message.stop_reason === "max_tokens" &&
      message.content.some((b) => b.type === "tool_use")
    ) {
      throw new Error("A resposta foi cortada no meio de uma chamada de ferramenta.");
    }
  }
}

function describe(error: unknown) {
  if (error instanceof Anthropic.AuthenticationError) return "Chave da API inválida.";
  if (error instanceof Anthropic.RateLimitError)
    return "Limite de uso da API atingido; tente em instantes.";
  if (error instanceof Anthropic.APIError) return `Erro da API (${error.status}).`;
  return error instanceof Error ? error.message : "Erro desconhecido.";
}
