import { describe, expect, it } from "vitest";
import { applyLlmReading, type LlmReading } from "./llm-reading";
import type { Swarm, SwarmAgent, SwarmMessage } from "./types";

const agent = (id: string, extra: Partial<SwarmAgent> = {}): SwarmAgent => ({
  id,
  level: "linha",
  parent: "regional:zona-norte",
  label: id.split(":")[1] ?? id,
  lng: -43.3,
  lat: -22.9,
  state: "ok",
  awake: false,
  summary: "Sem achados.",
  author: "regra",
  mode: "onibus",
  vehicleId: null,
  children: 0,
  ...extra,
});

const message = (id: string, from: string, to: string): SwarmMessage => ({
  id,
  kind: "diretiva",
  from,
  to,
  text: "Segure um carro no terminal.",
  state: "atencao",
});

const swarm: Swarm = {
  tick: 100,
  agents: [
    agent("regional:zona-norte", { level: "regional", parent: null, label: "Zona Norte" }),
    agent("linha:474", {
      awake: true,
      findings: [{ kind: "linha_lenta", medianKmh: 6, vehicles: 9 }],
    }),
    agent("linha:309"),
  ],
  messages: [message("m-rule", "linha:474", "regional:zona-norte")],
};

const reading = (extra: Partial<LlmReading> = {}): LlmReading => ({
  source: "modelo",
  model: "claude-opus-5-5",
  tick: 100,
  startedAt: 1_000,
  finishedAt: 2_000,
  costUsd: 1.38,
  calls: { total: 2, failed: 0, linha: 1, regional: 1 },
  agents: [],
  messages: [],
  ...extra,
});

describe("applyLlmReading", () => {
  it("passes the tree through when there is no reading", () => {
    expect(applyLlmReading(swarm, null)).toBe(swarm);
  });

  it("replaces state, summary and author of the read agents only", () => {
    const next = applyLlmReading(
      swarm,
      reading({
        agents: [
          {
            id: "linha:474",
            state: "critico",
            summary: "A 474 anda em comboio na Penha.",
            author: "llm:claude-opus-5-5",
          },
        ],
      }),
    );
    expect(next).not.toBe(swarm);
    const read = next.agents.find((item) => item.id === "linha:474");
    expect(read).toMatchObject({
      state: "critico",
      summary: "A 474 anda em comboio na Penha.",
      author: "llm:claude-opus-5-5",
      awake: true,
      level: "linha",
    });
    expect(read?.findings).toEqual(swarm.agents[1].findings);
    // Agents the model did not read keep the very same objects.
    expect(next.agents[0]).toBe(swarm.agents[0]);
    expect(next.agents[2]).toBe(swarm.agents[2]);
    expect(next.messages).toBe(swarm.messages);
    // The input is not mutated.
    expect(swarm.agents[1].author).toBe("regra");
  });

  it("skips agents the tree no longer has", () => {
    const next = applyLlmReading(
      swarm,
      reading({
        agents: [{ id: "linha:999", state: "critico", summary: "Sumiu.", author: "llm:x" }],
      }),
    );
    expect(next).toBe(swarm);
  });

  it("adds the model's messages between agents in the tree, once per id", () => {
    const next = applyLlmReading(
      swarm,
      reading({
        messages: [
          message("m-1", "regional:zona-norte", "linha:309"),
          message("m-1", "regional:zona-norte", "linha:309"),
          message("m-rule", "regional:zona-norte", "linha:474"),
          message("m-2", "regional:zona-norte", "linha:999"),
          message("m-3", "linha:999", "regional:zona-norte"),
        ],
      }),
    );
    expect(next.messages.map((item) => item.id)).toEqual(["m-rule", "m-1"]);
    expect(next.agents).toBe(swarm.agents);
  });

  it("returns the same tree when the reading changes nothing", () => {
    const [, line] = swarm.agents;
    const next = applyLlmReading(
      swarm,
      reading({
        agents: [{ id: line.id, state: line.state, summary: line.summary, author: line.author }],
        messages: [swarm.messages[0]],
      }),
    );
    expect(next).toBe(swarm);
  });
});
