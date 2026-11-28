import { describe, expect, it } from "vitest";
import type { Swarm, SwarmAgent, SwarmMessage } from "@/lib/swarm/types";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import { createHistory, HISTORY_MAX } from "./history";
import {
  announcement,
  authorshipNote,
  cityMetrics,
  condenseFinding,
  corridorRows,
  feedCount,
  feedOf,
  lineRows,
  regionFacts,
  regionRows,
  type Sample,
  stripSpeaker,
  swarmMetrics,
} from "./metrics";

function vehicle(id: string, speedKmh: number, extra: Partial<Vehicle> = {}): Vehicle {
  return {
    id,
    mode: "onibus",
    routeId: null,
    line: "474",
    lineName: null,
    direction: 0,
    // Madureira, in the Zona Norte.
    lng: -43.339,
    lat: -22.874,
    speedKmh,
    bearing: 0,
    timestamp: 1000,
    ...extra,
  };
}

const snapshot = (vehicles: Vehicle[], fetchedAt = 1000): TrafficSnapshot => ({
  source: "smtr-gtfs-rt",
  fetchedAt,
  vehicles,
  cells: [],
});

function agent(id: string, extra: Partial<SwarmAgent>): SwarmAgent {
  return {
    id,
    level: "veiculo",
    parent: null,
    label: id,
    lng: -43.339,
    lat: -22.874,
    state: "ok",
    awake: false,
    summary: "",
    author: "regra",
    mode: null,
    vehicleId: null,
    children: 0,
    ...extra,
  };
}

const message = (id: string, kind: SwarmMessage["kind"], from: string): SwarmMessage => ({
  id,
  kind,
  from,
  to: "x",
  text: id,
  state: "atencao",
});

// One region with a corridor in attention and a critical line; the other four have nothing.
const swarm: Swarm = {
  tick: 1000,
  agents: [
    agent("regional:zona-norte", {
      level: "regional",
      label: "Zona Norte",
      state: "atencao",
      awake: true,
      summary: "Zona Norte: 1 em atenção de 2; 1 linha com achados",
      children: 2,
    }),
    agent("regional:centro", {
      level: "regional",
      label: "Centro",
      summary: "Centro: nenhum corredor com 3 linhas ou mais nesta leitura",
    }),
    agent("rota:madureira", {
      level: "rota",
      parent: "regional:zona-norte",
      label: "Corredor Madureira",
      state: "atencao",
      awake: true,
      summary: "Corredor Madureira: 50% lentos em 2 linhas, a lentidão é do corredor",
      children: 2,
    }),
    agent("rota:penha", {
      level: "rota",
      parent: "regional:zona-norte",
      label: "Corredor Penha",
      summary: "Corredor Penha: fluindo",
      children: 1,
    }),
    agent("linha:474", {
      level: "linha",
      parent: "rota:madureira",
      label: "474",
      mode: "onibus",
      state: "critico",
      awake: true,
      summary: "474: comboio de 2 veículos perto de Madureira; linha lenta, mediana de 6 km/h",
      children: 3,
    }),
    agent("linha:383", {
      level: "linha",
      parent: "rota:madureira",
      label: "383",
      mode: "onibus",
      state: "atencao",
      awake: true,
      summary: "383: comboio de 2 veículos perto de Penha",
      children: 5,
    }),
    agent("linha:621", {
      level: "linha",
      parent: "rota:penha",
      label: "621",
      mode: "onibus",
      summary: "621: 2 veículos, mediana de 20 km/h",
      children: 2,
    }),
    agent("onibus:A1", {
      parent: "linha:474",
      state: "atencao",
      awake: true,
      vehicleId: "A1",
      author: "llm:claude-opus-5-5",
    }),
  ],
  messages: [
    message("m1", "consulta", "rota:madureira"),
    message("m2", "relatorio", "linha:474"),
    message("m3", "relatorio", "onibus:A1"),
    message("m4", "diretiva", "linha:474"),
  ],
};

describe("cityMetrics", () => {
  it("averages GPS vehicles only: estimated trains never enter a speed", () => {
    const city = cityMetrics(
      snapshot([
        vehicle("A", 5),
        vehicle("B", 15),
        vehicle("C", 40),
        vehicle("T1", 80, { mode: "metro", estimated: true }),
        // A metro train counts as an estimate even when the flag is missing.
        vehicle("T2", 80, { mode: "metro" }),
      ]),
    );
    expect(city.measured).toBe(3);
    expect(city.estimated).toBe(2);
    expect(city.averageKmh).toBe(20);
    expect(city.slow).toBe(1);
    expect(city.slowShare).toBeCloseTo(1 / 3);
    expect(city.bands).toEqual({ slow: 1, medium: 1, free: 1 });
    expect(city.modes).toEqual([
      { mode: "onibus", count: 3, estimated: false },
      { mode: "brt", count: 0, estimated: false },
      { mode: "metro", count: 2, estimated: true },
    ]);
  });

  it("has no average for an empty reading, or with no reading at all", () => {
    for (const reading of [snapshot([]), null]) {
      const city = cityMetrics(reading);
      expect(city.measured).toBe(0);
      expect(city.averageKmh).toBeNull();
      expect(city.slowShare).toBeNull();
    }
  });
});

describe("swarmMetrics", () => {
  it("counts per level, top first, and the escalations above the vehicles", () => {
    const metrics = swarmMetrics(swarm);
    expect(metrics.levels.map((row) => row.level)).toEqual([
      "regional",
      "rota",
      "linha",
      "veiculo",
    ]);
    expect(metrics.levels[2]).toEqual({
      level: "linha",
      total: 3,
      awake: 2,
      critico: 1,
      atencao: 1,
    });
    // The vehicle helper in attention is not an escalation.
    expect(metrics.critical).toBe(1);
    expect(metrics.attention).toBe(3);
    expect(metrics.awake).toBe(5);
    expect(metrics.messages).toEqual({ relatorio: 2, consulta: 1, diretiva: 1, total: 4 });
    expect(metrics.authors).toEqual({ rules: 7, models: 1, simulated: 0 });
  });

  it("is all zeros before the first reading", () => {
    const metrics = swarmMetrics(null);
    expect(metrics.total).toBe(0);
    expect(metrics.critical).toBe(0);
    expect(metrics.messages.total).toBe(0);
  });
});

describe("wording", () => {
  it("says who wrote the reports", () => {
    expect(authorshipNote({ rules: 10, models: 0 })).toBe(
      "Relatórios escritos por regras sobre o GPS ao vivo. Quando o modelo lê o enxame, reescreve só as linhas e as regiões.",
    );
    expect(authorshipNote({ rules: 1200, models: 0, simulated: 40 })).toBe(
      "40 relatórios de uma simulação sem modelo e 1.200 por regras, sobre o GPS ao vivo.",
    );
    expect(authorshipNote({ rules: 1200, models: 3 })).toBe(
      "3 relatórios escritos por agentes LLM e 1.200 por regras, sobre o GPS ao vivo.",
    );
    expect(authorshipNote({ rules: 9, models: 1 })).toBe(
      "1 relatório escrito por agentes LLM e 9 por regras, sobre o GPS ao vivo.",
    );
  });

  it("announces the escalations", () => {
    expect(announcement(swarmMetrics(swarm))).toBe(
      "Enxame: 1 agente crítico e 3 em atenção acima dos veículos.",
    );
  });

  it("drops the speaker's name and capitalizes", () => {
    expect(stripSpeaker("474: comboio", "474")).toBe("Comboio");
    expect(stripSpeaker("outra coisa", "474")).toBe("Outra coisa");
  });

  it("folds repeated bunches of a line into one phrase", () => {
    expect(condenseFinding("Comboio de 3 veículos perto de Irajá")).toBe(
      "Comboio de 3 veículos perto de Irajá",
    );
    expect(
      condenseFinding(
        "Comboio de 2 veículos perto de Irajá; comboio de 4 veículos perto de Maracanã; comboio de 2 veículos perto de Irajá; linha lenta, mediana de 7 km/h em 25 veículos",
      ),
    ).toBe(
      "3 comboios (8 veículos) perto de Irajá e Maracanã; linha lenta, mediana de 7 km/h em 25 veículos",
    );
    expect(
      condenseFinding(
        ["A", "B", "C", "D", "E"]
          .map((place) => `comboio de 2 veículos perto de ${place}`)
          .join("; "),
      ),
    ).toBe("5 comboios (10 veículos) perto de A, B, C e mais 2");
  });

  it("states a cut list as 'shown of total'", () => {
    expect(feedCount(60, 412)).toBe("60 de 412");
    expect(feedCount(12, 12)).toBe("12");
    expect(feedCount(60, 1412)).toBe("60 de 1.412");
  });
});

describe("regionRows", () => {
  it("gives every region a row, the ones with no corridors included", () => {
    const rows = regionRows(swarm, snapshot([vehicle("A", 6), vehicle("B", 30)]));
    expect(rows.map((row) => row.id)).toEqual([
      "centro",
      "zona-sul",
      "zona-norte",
      "barra-jacarepagua",
      "zona-oeste",
    ]);
    const norte = rows[2];
    expect(norte).toMatchObject({
      agentId: "regional:zona-norte",
      state: "atencao",
      corridors: { total: 2, critico: 0, atencao: 1 },
      linesWithFindings: 2,
      vehicles: 2,
      averageKmh: 18,
      bands: { slow: 1, medium: 0, free: 1 },
      summary: "1 em atenção de 2; 1 linha com achados",
    });
    expect(regionFacts(norte)).toEqual([
      "2 veículos",
      "média de 18 km/h",
      "1 de 2 corredores em alerta",
      "2 linhas com achados",
    ]);
    const centro = rows[0];
    expect(centro.corridors.total).toBe(0);
    expect(regionFacts(centro)).toEqual([
      "sem veículos com GPS",
      "sem corredores",
      "nenhuma linha com achados",
    ]);
  });

  it("keeps an estimated train out of a region's speed", () => {
    const rows = regionRows(
      swarm,
      snapshot([vehicle("A", 10), vehicle("T", 90, { mode: "metro", estimated: true })]),
    );
    expect(rows[2].vehicles).toBe(1);
    expect(rows[2].averageKmh).toBe(10);
  });

  it("has five quiet rows before the first reading", () => {
    const rows = regionRows(null, null);
    expect(rows).toHaveLength(5);
    expect(rows.every((row) => row.state === "ok" && row.vehicles === 0)).toBe(true);
  });
});

describe("lineRows and corridorRows", () => {
  it("lists the lines with findings, worst first, with their median speed", () => {
    const rows = lineRows(
      swarm,
      snapshot([
        vehicle("A", 4),
        vehicle("B", 6),
        vehicle("C", 20),
        vehicle("T", 90, { line: "474", mode: "metro", estimated: true }),
      ]),
    );
    expect(rows.map((row) => row.id)).toEqual(["linha:474", "linha:383"]);
    expect(rows[0]).toMatchObject({
      name: "Linha 474",
      state: "critico",
      vehicles: 3,
      medianKmh: 6,
      finding: "Comboio de 2 veículos perto de Madureira; linha lenta, mediana de 6 km/h",
      corridor: "Corredor Madureira",
    });
    expect(rows[1].medianKmh).toBeNull();
  });

  it("ranks the corridors by state, then by lines with findings", () => {
    const rows = corridorRows(swarm);
    expect(rows.map((row) => row.id)).toEqual(["rota:madureira", "rota:penha"]);
    expect(rows[0]).toMatchObject({
      lines: 2,
      linesWithFindings: 2,
      region: "Zona Norte",
      reading: "50% lentos em 2 linhas, a lentidão é do corredor",
    });
  });

  it("is empty without a swarm", () => {
    expect(lineRows(null, null)).toEqual([]);
    expect(corridorRows(null)).toEqual([]);
  });
});

describe("feedOf", () => {
  it("filters by kind and caps the list, keeping the total", () => {
    expect(feedOf(swarm, "todas", 2)).toMatchObject({ total: 4 });
    expect(feedOf(swarm, "todas", 2).items.map((item) => item.id)).toEqual(["m1", "m2"]);
    expect(feedOf(swarm, "relatorio", 60).items.map((item) => item.id)).toEqual(["m2", "m3"]);
    expect(feedOf(swarm, "diretiva", 60).total).toBe(1);
    expect(feedOf(null, "todas", 60)).toEqual({ items: [], total: 0 });
  });
});

describe("history", () => {
  const sample = (at: number): Sample => ({
    at,
    vehicles: 1,
    averageKmh: 20,
    slowShare: 0.2,
    critical: 0,
    attention: 0,
    awake: 0,
  });

  it("adds one sample per reading: a repeated or older reading adds nothing", () => {
    const history = createHistory();
    let calls = 0;
    history.subscribe(() => calls++);
    expect(history.push(sample(1000))).toBe(true);
    const first = history.getSnapshot();
    expect(history.push(sample(1000))).toBe(false);
    expect(history.push(sample(980))).toBe(false);
    expect(history.getSnapshot()).toBe(first);
    expect(history.push(sample(1020))).toBe(true);
    expect(history.getSnapshot().map((item) => item.at)).toEqual([1000, 1020]);
    expect(calls).toBe(2);
  });

  it("keeps the latest samples up to its cap", () => {
    const history = createHistory();
    for (let i = 0; i < HISTORY_MAX + 10; i++) history.push(sample(1000 + i * 20));
    const kept = history.getSnapshot();
    expect(kept).toHaveLength(HISTORY_MAX);
    expect(kept[0].at).toBe(1000 + 10 * 20);
    expect(kept.at(-1)?.at).toBe(1000 + (HISTORY_MAX + 9) * 20);
  });
});
