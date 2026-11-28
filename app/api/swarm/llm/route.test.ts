import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LlmReadingResponse } from "@/lib/swarm/llm-reading";
import { SAMPLE_SNAPSHOT } from "@/lib/swarm/regional-sample";

vi.mock("@/lib/traffic/snapshot", () => ({
  pinSnapshot: () => () => Promise.resolve(SAMPLE_SNAPSHOT),
}));

const post = async () => {
  const { POST } = await import("./route");
  return POST(new Request("http://localhost/api/swarm/llm", { method: "POST" }));
};

beforeEach(() => {
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/swarm/llm", () => {
  it("answers a simulated reading in mock mode, without a key", async () => {
    vi.stubEnv("AGENT_MODE", "mock");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
    const response = await post();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = (await response.json()) as LlmReadingResponse;
    expect(body).toMatchObject({ cached: false, reading: { source: "simulacao", costUsd: 0 } });
    expect(typeof body.nextRunAt).toBe("number");
    const reading = body.reading;
    if (!reading) throw new Error("no reading");
    expect(reading.tick).toBe(SAMPLE_SNAPSHOT.fetchedAt);
    expect(reading.agents.length).toBeGreaterThan(0);
    expect(reading.agents.every((agent) => agent.author === "simulacao")).toBe(true);

    const { buildSwarm } = await import("@/lib/swarm/build-swarm");
    const ids = new Set(buildSwarm(SAMPLE_SNAPSHOT).agents.map((agent) => agent.id));
    for (const message of reading.messages) expect(ids.has(message.to)).toBe(true);
  });

  it("answers 503 in pt-BR when the key is missing, and starts nothing", async () => {
    vi.stubEnv("AGENT_MODE", "real");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
    const response = await post();
    expect(response.status).toBe(503);
    const body = (await response.json()) as LlmReadingResponse;
    expect(body.reading).toBeNull();
    expect(body.error).toContain("Falta ANTHROPIC_API_KEY");
  });
});
