import Anthropic from "@anthropic-ai/sdk";
import { mockEnabled } from "@/lib/agent/mock";
import { createLlmReader, liveSwarm, readCity, simulateReading } from "@/lib/swarm/llm-live";
import { LLM_READING_INTERVAL_MS, type LlmReadingResponse } from "@/lib/swarm/llm-reading";
import { pinSnapshot } from "@/lib/traffic/snapshot";

// The model's reading of the swarm, lines and regionals (lib/swarm/llm-live.ts). A run is ~300
// calls over 65-96 s; the reader aborts it at 240 s so the function answers before this limit.
export const maxDuration = 300;

// Module state: one reader per server instance, so the interval guard is per instance.
const reader = createLlmReader<string>({
  run: async (trafficUrl, signal) => {
    const snapshot = await pinSnapshot(trafficUrl)();
    return readCity({ client: new Anthropic({ maxRetries: 3 }), snapshot, signal });
  },
  onError: (error) => console.error("swarm llm run failed", error),
});

const reply = (body: LlmReadingResponse, status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const trafficUrl = new URL("/api/traffic", request.url).toString();

  // A canned reading over the real rule swarm: no model call, no key read, no throttle.
  if (mockEnabled()) {
    const now = Date.now();
    try {
      const snapshot = await pinSnapshot(trafficUrl)();
      const reading = simulateReading(liveSwarm(snapshot), now);
      return reply({ reading, cached: false, nextRunAt: now + LLM_READING_INTERVAL_MS }, 200);
    } catch (error) {
      console.error("swarm llm simulation failed", error);
      return reply(
        { reading: null, cached: false, nextRunAt: now, error: "Não foi possível ler a frota." },
        502,
      );
    }
  }

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    return reply(
      {
        ...reader.peek(),
        error: "Falta ANTHROPIC_API_KEY no servidor: o enxame segue só com regras.",
      },
      503,
    );
  }

  const { status, body } = await reader.read(trafficUrl, request.signal);
  return reply(body, status);
}
