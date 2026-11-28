import { expect, test } from "vitest";
import { agentBranch, agentName, authorName, branchIds, indexSwarm, vehicleAgentId } from "./tree";
import type { Swarm, SwarmAgent } from "./types";

const agent = (
  id: string,
  level: SwarmAgent["level"],
  parent: string | null,
  extra: Partial<SwarmAgent> = {},
): SwarmAgent => ({
  id,
  level,
  parent,
  label: id.split(":")[1],
  lng: -43.2,
  lat: -22.9,
  state: "ok",
  awake: false,
  summary: "",
  author: "regra",
  mode: level === "veiculo" || level === "linha" ? "onibus" : null,
  vehicleId: level === "veiculo" ? id.split(":")[1] : null,
  children: 0,
  ...extra,
});

const swarm: Swarm = {
  tick: 1_000,
  agents: [
    agent("regional:zona-norte", "regional", null, { awake: true, state: "atencao" }),
    agent("rota:madureira", "rota", "regional:zona-norte", { awake: true, state: "critico" }),
    agent("linha:474", "linha", "rota:madureira", { awake: true, state: "critico" }),
    agent("linha:10", "linha", "rota:madureira"),
    agent("linha:9", "linha", "rota:madureira", { awake: true, state: "atencao" }),
    agent("onibus:B1", "veiculo", "linha:474", { awake: true, state: "atencao" }),
    agent("onibus:B2", "veiculo", "linha:474"),
  ],
  messages: [
    {
      id: "consulta:linha:474>onibus:B1",
      kind: "consulta",
      from: "linha:474",
      to: "onibus:B1",
      text: "Parado no terminal ou na rua?",
      state: "critico",
    },
    {
      id: "relatorio:onibus:B1>linha:474",
      kind: "relatorio",
      from: "onibus:B1",
      to: "linha:474",
      text: "Parado desde a leitura anterior",
      state: "atencao",
    },
  ],
};

test("the branch of a line: its chain of command, its vehicles and this tick's messages", () => {
  const branch = agentBranch(swarm, "linha:474");
  expect(branch?.ancestors.map((item) => item.id)).toEqual([
    "regional:zona-norte",
    "rota:madureira",
  ]);
  expect(branch?.children.map((item) => item.id)).toEqual(["onibus:B1", "onibus:B2"]);
  expect(branch?.below).toEqual({ total: 2, awake: 1, critico: 0, atencao: 1 });
  expect(branch?.sent.map((message) => message.kind)).toEqual(["consulta"]);
  expect(branch?.received.map((message) => message.kind)).toEqual(["relatorio"]);
});

test("subordinates come most urgent first, numbers in their natural order", () => {
  const branch = agentBranch(swarm, "rota:madureira");
  expect(branch?.children.map((item) => item.id)).toEqual(["linha:474", "linha:9", "linha:10"]);
  expect(branch?.belowByLevel.map((row) => [row.level, row.tally.total])).toEqual([
    ["linha", 3],
    ["veiculo", 2],
  ]);
});

test("a regional agent has no superior and counts the whole tree under it", () => {
  const branch = agentBranch(swarm, "regional:zona-norte");
  expect(branch?.ancestors).toEqual([]);
  expect(branch?.below).toEqual({ total: 6, awake: 4, critico: 2, atencao: 2 });
});

test("an unknown agent has no branch", () => {
  expect(agentBranch(swarm, "linha:000")).toBeNull();
  expect(branchIds(swarm, "linha:000")).toBeNull();
});

test("what the map lights: the path from the top and the direct subordinates", () => {
  expect(branchIds(swarm, "linha:474")).toEqual({
    lineage: ["regional:zona-norte", "rota:madureira", "linha:474"],
    children: ["onibus:B1", "onibus:B2"],
  });
});

test("a vehicle leads to the helper agent riding it", () => {
  expect(vehicleAgentId(swarm, "B1")).toBe("onibus:B1");
  expect(vehicleAgentId(swarm, "nope")).toBeNull();
  expect(vehicleAgentId(null, "B1")).toBeNull();
});

test("the index is built once per swarm object", () => {
  expect(indexSwarm(swarm)).toBe(indexSwarm(swarm));
});

test("names read as people say them", () => {
  const { byId } = indexSwarm(swarm);
  expect(agentName(byId.get("linha:474") as SwarmAgent)).toBe("Linha 474");
  expect(agentName(byId.get("onibus:B1") as SwarmAgent)).toBe("Ônibus B1");
  expect(agentName(byId.get("rota:madureira") as SwarmAgent)).toBe("madureira");
});

test("authorName says who wrote a report, and never passes a simulation for a model", () => {
  expect(authorName("regra")).toBe("regra (sem modelo)");
  expect(authorName("simulacao")).toBe("simulação (sem modelo)");
  expect(authorName("llm:claude-opus-5-5")).toBe("claude-opus-5-5");
});
