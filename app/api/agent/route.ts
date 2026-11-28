import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { AgentEvent } from "@/lib/agent/events";
import { mockEnabled, runMock } from "@/lib/agent/mock";
import { ANALYST_PROMPT } from "@/lib/agent/prompt";
import { reviewProposal } from "@/lib/agent/review";
import { runRole } from "@/lib/agent/run";
import { analystTools } from "@/lib/agent/tools";
import { pinSnapshot } from "@/lib/traffic/snapshot";

// A run makes several model calls, the reviews included; the default function limit would cut it off.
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
  const mock = mockEnabled();
  if (!mock && !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    return Response.json(
      { error: "Falta ANTHROPIC_API_KEY em .env.local: o agente não pode rodar." },
      { status: 503 },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      let sent = 0;
      const emit = (event: AgentEvent) => {
        if (!open) return;
        sent += 1;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        const read = pinSnapshot(new URL("/api/traffic", request.url).toString());
        const run = () => runAgent(body.data.messages, emit, read, request.signal);
        if (mock) await runMock({ emit, read, signal: request.signal });
        else {
          // The API can drop a stream right after accepting it (overload, a reset connection).
          // While nothing has reached the page, the run starts over once instead of ending there.
          await run().catch((error) => {
            if (sent > 0 || request.signal.aborted || !isTransient(error)) throw error;
            return run();
          });
        }
      } catch (error) {
        // The page gets a short message; the cause stays in the server log.
        if (!request.signal.aborted) console.error("agent run failed", error);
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

// The analyst leads the run. Each proposal it makes stops at the reviewer (inside propor_acao) and
// goes on to the operator only with a verdict attached. Roles and limits: lib/agent/roles.ts.
async function runAgent(
  messages: z.infer<typeof Body>["messages"],
  emit: (event: AgentEvent) => void,
  read: ReturnType<typeof pinSnapshot>,
  signal: AbortSignal,
) {
  const client = new Anthropic();
  await runRole({
    client,
    role: "analista",
    system: ANALYST_PROMPT,
    tools: analystTools({ agent: "analista", scope: "analista", emit, read }, (id, draft) =>
      reviewProposal({ client, id, draft, emit, read, signal }),
    ),
    messages,
    signal,
    onDelta: (kind, delta) => emit({ type: kind, delta }),
  });
}

/** An API failure worth one more try: no HTTP status (the stream broke), overload or rate limit. */
function isTransient(error: unknown) {
  return (
    error instanceof Anthropic.APIError &&
    (error.status === undefined || error.status === 429 || error.status >= 500)
  );
}

function describe(error: unknown) {
  if (error instanceof Anthropic.AuthenticationError) return "Chave da API inválida.";
  if (error instanceof Anthropic.RateLimitError)
    return "Limite de uso da API atingido; tente em instantes.";
  if (error instanceof Anthropic.APIError) {
    return error.status
      ? `Erro da API (${error.status}).`
      : "A API interrompeu a resposta. Tente de novo em instantes.";
  }
  return error instanceof Error ? error.message : "Erro desconhecido.";
}
