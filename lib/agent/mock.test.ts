import { afterEach, expect, test, vi } from "vitest";
import { aggregateCells } from "@/lib/traffic/grid";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import type { AgentEvent } from "./events";
import { mockEnabled, runMock } from "./mock";

afterEach(() => vi.unstubAllEnvs());

test.each([
  // AGENT_MODE, AGENT_MOCK, VERCEL_ENV, scripted?
  [undefined, undefined, "production", false],
  ["mock", undefined, "production", true],
  [" Mock ", undefined, "production", true],
  ["real", undefined, "production", false],
  ["real", "1", "production", false],
  [undefined, "1", undefined, true],
  ["", "1", undefined, true],
])("AGENT_MODE=%s AGENT_MOCK=%s on %s: scripted run %s", (mode, legacy, env, scripted) => {
  vi.stubEnv("AGENT_MODE", mode);
  vi.stubEnv("AGENT_MOCK", legacy);
  vi.stubEnv("VERCEL_ENV", env);
  expect(mockEnabled()).toBe(scripted);
});

// Eight buses crawling in one block of Copacabana: six of line 474 in a convoy, two of line 455.
const vehicles: Vehicle[] = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({
  id: `V${i}`,
  mode: "onibus",
  routeId: null,
  line: i < 6 ? "474" : "455",
  lineName: i < 6 ? "Jacaré - Copacabana" : "Méier - Copacabana",
  direction: 0,
  lng: -43.186 + i * 1e-4,
  lat: -22.971,
  speedKmh: 3,
  bearing: null,
  timestamp: 0,
}));
const snapshot: TrafficSnapshot = {
  source: "smtr-gtfs-rt",
  fetchedAt: 0,
  vehicles,
  cells: aggregateCells(vehicles),
};

test("the scripted run says it is simulated and walks every verdict path", async () => {
  const events: AgentEvent[] = [];
  await runMock({
    emit: (event) => events.push(event),
    read: async () => snapshot,
    signal: new AbortController().signal,
    pace: 0,
  });

  expect(events[0]).toEqual({ type: "simulated" });
  const verdicts = events.flatMap((event) =>
    event.type === "review" ? [event.revisao.parecer] : [],
  );
  expect(verdicts).toEqual(["confirmada", "confirmada", "reprovada"]);
  // The rejected one is on the trail but not among the cards.
  expect(events.filter((event) => event.type === "proposal")).toHaveLength(2);
  expect(events.some((event) => event.type === "tool_start" && event.agent === "revisor")).toBe(
    true,
  );
  expect(events.at(-1)?.type).toBe("text");
});
