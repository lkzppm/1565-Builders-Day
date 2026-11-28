import { describe, expect, it, vi } from "vitest";
import { buildSwarm } from "./build-swarm";
import { createLlmReader, describeCalls, mergeRuns, simulateReading } from "./llm-live";
import type { LlmReading } from "./llm-reading";
import { AUTHOR } from "./regional-llm";
import { SAMPLE_PREVIOUS, SAMPLE_SNAPSHOT } from "./regional-sample";

const MIN = 60_000;
const INTERVAL = 5 * MIN;

const reading = (startedAt: number): LlmReading => ({
  source: "modelo",
  model: "claude-opus-5-5",
  tick: 1,
  startedAt,
  finishedAt: startedAt + 1,
  costUsd: 1.4,
  calls: { total: 2, failed: 0, linha: 1, regional: 1 },
  agents: [],
  messages: [],
});

/** A run that waits until the test settles it, and the clock it runs against. */
function harness() {
  let time = 0;
  const runs: {
    signal: AbortSignal;
    resolve: (value: LlmReading) => void;
    reject: (error: unknown) => void;
  }[] = [];
  const run = vi.fn(
    (_context: null, signal: AbortSignal) =>
      new Promise<LlmReading>((resolve, reject) => {
        runs.push({ signal, resolve, reject });
        signal.addEventListener("abort", () => reject(new Error("aborted")));
      }),
  );
  const onError = vi.fn();
  const reader = createLlmReader({ run, now: () => time, interval: INTERVAL, onError });
  return {
    reader,
    run,
    runs,
    onError,
    tick: (ms: number) => {
      time += ms;
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createLlmReader", () => {
  it("starts one run per interval and serves the kept reading inside it", async () => {
    const { reader, run, runs, tick } = harness();
    const first = reader.read(null);
    await flush();
    runs[0].resolve(reading(0));
    expect(await first).toMatchObject({
      status: 200,
      body: { cached: false, nextRunAt: INTERVAL },
    });

    tick(2 * MIN);
    const again = await reader.read(null);
    expect(again).toMatchObject({ status: 200, body: { cached: true } });
    expect(again.body.reading?.startedAt).toBe(0);
    expect(run).toHaveBeenCalledTimes(1);

    tick(3 * MIN);
    const next = reader.read(null);
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
    runs[1].resolve(reading(INTERVAL));
    expect((await next).body.reading?.startedAt).toBe(INTERVAL);
  });

  it("lets concurrent requests await the same run", async () => {
    const { reader, run, runs } = harness();
    const a = reader.read(null);
    const b = reader.read(null);
    await flush();
    expect(run).toHaveBeenCalledTimes(1);
    runs[0].resolve(reading(0));
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra.status).toBe(200);
    expect(rb.body.reading).toBe(ra.body.reading);
  });

  it("aborts the run only when every waiter has left", async () => {
    const { reader, runs, onError } = harness();
    const one = new AbortController();
    const two = new AbortController();
    const a = reader.read(null, one.signal);
    const b = reader.read(null, two.signal);
    await flush();
    one.abort();
    expect((await a).status).toBe(499);
    expect(runs[0].signal.aborted).toBe(false);
    two.abort();
    expect((await b).status).toBe(499);
    expect(runs[0].signal.aborted).toBe(true);
    await flush();
    // Nobody was waiting: not an error worth a log line.
    expect(onError).not.toHaveBeenCalled();
  });

  it("counts a failed run against the interval: 429 with no kept reading", async () => {
    const { reader, run, runs, tick, onError } = harness();
    const first = reader.read(null);
    await flush();
    runs[0].reject(new Error("Chave da API inválida."));
    const failed = await first;
    expect(failed).toMatchObject({ status: 502, body: { reading: null } });
    expect(failed.body.error).toBe("Chave da API inválida.");
    expect(onError).toHaveBeenCalledTimes(1);

    tick(MIN);
    const throttled = await reader.read(null);
    expect(throttled.status).toBe(429);
    expect(throttled.body).toMatchObject({ reading: null, nextRunAt: INTERVAL });
    expect(throttled.body.error).toMatch(/próxima tentativa sai às \d\d:\d\d/);
    expect(run).toHaveBeenCalledTimes(1);

    tick(4 * MIN);
    reader.read(null);
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("keeps the last good reading on a failure body", async () => {
    const { reader, runs, tick } = harness();
    const first = reader.read(null);
    await flush();
    runs[0].resolve(reading(0));
    await first;
    tick(INTERVAL);
    const second = reader.read(null);
    await flush();
    runs[1].reject(new Error("boom"));
    expect(await second).toMatchObject({
      status: 502,
      body: { cached: true, error: "boom", reading: { startedAt: 0 } },
    });
  });
});

describe("the deadline", () => {
  it("aborts a run that takes too long and answers 502", async () => {
    const onError = vi.fn();
    const reader = createLlmReader({
      run: (_context: null, signal) =>
        new Promise<LlmReading>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
      deadlineMs: 5,
      onError,
    });
    const outcome = await reader.read(null);
    expect(outcome.status).toBe(502);
    expect(outcome.body.error).toMatch(/interrompida/);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe("mergeRuns", () => {
  const base = buildSwarm(SAMPLE_SNAPSHOT, SAMPLE_PREVIOUS);
  const line = base.agents.find((agent) => agent.level === "linha");
  if (!line) throw new Error("no line");

  it("keeps the agents the model read and the messages it added, once each", () => {
    const changed = {
      ...base,
      agents: base.agents.map((agent) =>
        agent.id === line.id ? { ...agent, summary: "lida", author: AUTHOR } : agent,
      ),
      messages: [
        ...base.messages,
        {
          id: "diretiva-llm:x>y",
          kind: "diretiva" as const,
          from: line.id,
          to: "y",
          text: "t",
          state: "ok" as const,
        },
      ],
    };
    const merged = mergeRuns(base, [changed, changed]);
    expect(merged.agents).toEqual([
      { id: line.id, state: line.state, summary: "lida", author: AUTHOR },
    ]);
    expect(merged.messages.map((message) => message.id)).toEqual(["diretiva-llm:x>y"]);
  });
});

describe("describeCalls", () => {
  const stat = (error?: string) => ({
    level: "linha" as const,
    agentId: "linha:1",
    ok: false,
    ms: 1,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    error,
  });
  it("reads the status the SDK puts at the start of its message", () => {
    expect(describeCalls([stat('401 {"type":"error"}')])).toBe("Chave da API inválida.");
    expect(describeCalls([stat("529 overloaded")])).toBe("Erro da API (529) em todas as chamadas.");
    expect(describeCalls([stat()])).toMatch(/fora do formato/);
  });
});

describe("simulateReading", () => {
  const swarm = buildSwarm(SAMPLE_SNAPSHOT, SAMPLE_PREVIOUS);
  const result = simulateReading(swarm, 1000);
  const ids = new Set(swarm.agents.map((agent) => agent.id));

  it("reads the awake lines and regionals with canned, marked words", () => {
    expect(result).toMatchObject({ source: "simulacao", costUsd: 0, startedAt: 1000 });
    expect(result.agents.length).toBeGreaterThan(0);
    for (const agent of result.agents) {
      expect(ids.has(agent.id)).toBe(true);
      expect(agent.author).toBe("simulacao");
      expect(agent.summary.startsWith("Simulação: ")).toBe(true);
      expect(agent.id).toMatch(/^(linha|regional):/);
    }
    expect(result.agents.some((agent) => agent.id === "regional:zona-norte")).toBe(true);
  });

  it("sends directives only to agents that exist", () => {
    expect(result.messages.length).toBeGreaterThan(0);
    for (const message of result.messages) {
      expect(ids.has(message.from)).toBe(true);
      expect(ids.has(message.to)).toBe(true);
    }
  });

  it("is deterministic", () => {
    expect(simulateReading(swarm, 1000)).toEqual(result);
  });
});
