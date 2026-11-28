import { describe, expect, it } from "vitest";
import { buildSwarm } from "@/lib/swarm/build-swarm";
import type { Swarm, SwarmAgent, SwarmFinding } from "@/lib/swarm/types";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import { swarmMetrics } from "./metrics";
import { cityProblems, type Problem } from "./problems";

function agent(id: string, extra: Partial<SwarmAgent>): SwarmAgent {
  return {
    id,
    level: "veiculo",
    parent: null,
    label: id.split(":")[1],
    lng: -43.2,
    lat: -22.9,
    state: "critico",
    awake: true,
    summary: "",
    author: "regra",
    mode: null,
    vehicleId: null,
    children: 0,
    ...extra,
  };
}

const bunch = (place: string, vehicles: string[], lng = -43.25, lat = -22.88): SwarmFinding => ({
  kind: "comboio",
  place,
  lng,
  lat,
  vehicles,
});
const ids = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}${i}`);

const line = (label: string, findings: SwarmFinding[], extra: Partial<SwarmAgent> = {}) =>
  agent(`linha:${label}`, {
    level: "linha",
    parent: "rota:bonsucesso",
    mode: "onibus",
    findings,
    ...extra,
  });

const swarm: Swarm = {
  tick: 1000,
  agents: [
    agent("regional:zona-sul", {
      level: "regional",
      label: "Zona Sul",
      findings: [{ kind: "regiao", corridors: 6, critical: 2, attention: 1, alertLines: 23 }],
    }),
    agent("regional:zona-norte", {
      level: "regional",
      label: "Zona Norte",
      lng: -43.29,
      lat: -22.872,
      findings: [{ kind: "regiao", corridors: 3, critical: 3, attention: 0, alertLines: 4 }],
    }),
    agent("regional:centro", {
      level: "regional",
      label: "Centro",
      findings: [{ kind: "regiao", corridors: 4, critical: 1, attention: 1, alertLines: 1 }],
    }),
    agent("rota:copacabana", {
      level: "rota",
      parent: "regional:zona-sul",
      label: "Corredor Copacabana",
      findings: [
        {
          kind: "corredor_lento",
          share: 0.8,
          slow: 4,
          vehicles: 5,
          lines: 11,
          slowLines: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
          bounds: [-43.19, -22.97, -43.18, -22.96],
        },
      ],
    }),
    agent("rota:lagoa", {
      level: "rota",
      parent: "regional:zona-sul",
      label: "Corredor Lagoa",
      lng: -43.205,
      lat: -22.973,
      findings: [
        {
          kind: "corredor_lento",
          share: 0.6,
          slow: 9,
          vehicles: 15,
          lines: 9,
          slowLines: ["161", "409", "435", "438", "439", "473", "584"],
          bounds: [-43.21, -22.98, -43.2, -22.97],
        },
      ],
    }),
    agent("rota:bonsucesso", {
      level: "rota",
      parent: "regional:zona-norte",
      label: "Corredor Bonsucesso",
      state: "atencao",
    }),
    line(
      "483",
      [
        bunch("Bonsucesso", ["B1", "B2"]),
        bunch("Copacabana", ids("C", 6), -43.18, -22.97),
        bunch("Caju", ["D1", "D2"]),
        bunch("Bonsucesso", ["E1", "E2"]),
      ],
      { children: 27 },
    ),
    line(
      "426",
      [1, 2, 3, 4].map((i) => bunch(`Lugar ${i}`, [`F${i}a`, `F${i}b`])),
      {
        children: 20,
      },
    ),
    line(
      "863",
      [bunch("Freguesia", ids("G", 3)), { kind: "linha_lenta", medianKmh: 7.6, vehicles: 9 }],
      { children: 9 },
    ),
    line("169", [{ kind: "linha_lenta", medianKmh: 7, vehicles: 9 }], { children: 9 }),
    line("100", [bunch("Penha", ["H1", "H2"])], { children: 3 }),
    line("20", [bunch("Recreio", ["J1", "J2"])], { mode: "brt", children: 3 }),
    line("999", [], { summary: "999: relatório de um modelo, sem números" }),
    // Not problems: a vehicle helper, a line in attention.
    agent("onibus:C0", { parent: "linha:483", vehicleId: "C0", lng: -43.181, lat: -22.971 }),
    agent("onibus:K1", { parent: "linha:169", vehicleId: "K1", lng: -43.3, lat: -22.85 }),
    line("383", [bunch("Penha", ["L1", "L2"])], { state: "atencao" }),
  ],
  messages: [],
};

const snapshot = (vehicles: Vehicle[]): TrafficSnapshot => ({
  source: "smtr-gtfs-rt",
  fetchedAt: 1000,
  vehicles,
  cells: [],
});

function vehicle(
  id: string,
  lineNumber: string,
  lng: number,
  lat: number,
  extra: Partial<Vehicle> = {},
): Vehicle {
  return {
    id,
    mode: "onibus",
    routeId: null,
    line: lineNumber,
    lineName: null,
    direction: 0,
    lng,
    lat,
    speedKmh: 30,
    bearing: 0,
    timestamp: 1000,
    ...extra,
  };
}

const byId = (problems: Problem[], id: string) => {
  const problem = problems.find((item) => item.id === id);
  if (!problem) throw new Error(`no problem ${id}`);
  return problem;
};

const ASK = "Confira nos dados ao vivo, diga a causa mais provável e proponha o que fazer.";

describe("cityProblems", () => {
  const problems = cityProblems(
    swarm,
    snapshot([
      vehicle("C0", "483", -43.18, -22.97, { lineName: null }),
      vehicle("C1", "483", -43.181, -22.971, { lineName: "Penha - General Osório" }),
    ]),
  );

  it("has one problem per critical agent above the vehicles, regions first, heaviest first", () => {
    expect(problems).toHaveLength(swarmMetrics(swarm).critical);
    expect(problems.map((problem) => problem.id)).toEqual([
      "regional:zona-norte",
      "regional:zona-sul",
      "regional:centro",
      "rota:lagoa",
      "rota:copacabana",
      "linha:483",
      "linha:863",
      "linha:426",
      "linha:100",
      "linha:20",
      "linha:169",
      "linha:999",
    ]);
    expect(cityProblems(null, null)).toEqual([]);
  });

  it("always has somewhere to pin and to frame, and no swarm jargon", () => {
    for (const problem of problems) {
      expect(problem.places.length).toBeGreaterThan(0);
      expect(problem.frame.length).toBeGreaterThan(0);
      expect(problem.facts.length).toBeLessThanOrEqual(3);
      const words = [
        problem.title,
        problem.body,
        ...problem.facts.flatMap((fact) => [fact.label, fact.value]),
        ...problem.places.flatMap((place) => [place.label, place.text]),
      ].join(" ");
      expect(words).not.toMatch(/agente|enxame|achado/i);
    }
  });

  it("explains a line with several bunches", () => {
    const problem = byId(problems, "linha:483");
    expect(problem).toMatchObject({
      kind: "Linha",
      where: "Corredor Bonsucesso · Zona Norte",
      title: "Linha 483: 4 comboios, o maior com 6 ônibus perto de Copacabana",
      subtitle: "Penha - General Osório",
      body: "12 dos 27 ônibus da linha andam em comboio, em 4 lugares: a menos de 400 m um do outro e no mesmo sentido. Eles chegam juntos ao ponto e deixam um intervalo maior atrás: quem chega depois espera mais.",
      facts: [
        { label: "Em comboio", value: "12 de 27" },
        { label: "Comboios", value: "4" },
        { label: "Maior comboio", value: "6 ônibus" },
      ],
      suggestion:
        "Sugestão da regra: segurar no ponto, por até 3 min, o último ônibus de cada comboio, para o intervalo atrás dele fechar. Nada foi enviado à operação.",
      question: `A linha 483 (Penha - General Osório) tem 4 comboios, o maior com 6 ônibus perto de Copacabana nesta leitura do GPS. ${ASK}`,
      author: "regra",
    });
    expect(problem.places[0]).toEqual({
      lng: -43.18,
      lat: -22.97,
      label: "Comboio · 6 ônibus",
      text: "Perto de Copacabana · 6 ônibus",
    });
    expect(problem.places).toHaveLength(4);
    // Snapshot fixes where it has them, the swarm's vehicle agents otherwise.
    expect(problem.frame).toContainEqual([-43.181, -22.971]);
    expect(problem.frame).toContainEqual([-43.25, -22.88]);
  });

  it("explains one bunch, equal bunches, a slow line with a bunch and a slow line", () => {
    expect(byId(problems, "linha:100")).toMatchObject({
      title: "Linha 100: comboio de 2 ônibus perto de Penha",
      subtitle: null,
      body: "2 ônibus da linha andam juntos, a menos de 400 m um do outro e no mesmo sentido. Eles chegam juntos ao ponto e deixam um intervalo maior atrás: quem chega depois espera mais.",
      facts: [
        { label: "Em comboio", value: "2 de 3" },
        { label: "Comboios", value: "1" },
        { label: "Maior comboio", value: "2 ônibus" },
      ],
      suggestion:
        "Sugestão da regra: segurar no ponto, por até 3 min, o último ônibus do comboio, para o intervalo atrás dele fechar. Nada foi enviado à operação.",
      question: `A linha 100 tem comboio de 2 ônibus perto de Penha nesta leitura do GPS. ${ASK}`,
    });
    expect(byId(problems, "linha:20").title).toBe(
      "Linha 20: comboio de 2 veículos perto de Recreio",
    );
    expect(byId(problems, "linha:426").title).toBe("Linha 426: 4 comboios de 2 ônibus");

    const slowBunch = byId(problems, "linha:863");
    expect(slowBunch.title).toBe("Linha 863 lenta, com comboio de 3 ônibus perto de Freguesia");
    expect(slowBunch.body).toBe(
      "3 ônibus da linha andam juntos, a menos de 400 m um do outro e no mesmo sentido. Eles chegam juntos ao ponto e deixam um intervalo maior atrás: quem chega depois espera mais. A linha toda está lenta: metade dos 9 ônibus anda a 8 km/h ou menos.",
    );
    expect(slowBunch.facts[2]).toEqual({ label: "Mediana da linha", value: "8 km/h" });

    const slow = byId(problems, "linha:169");
    expect(slow).toMatchObject({
      title: "Linha 169 lenta: mediana de 7 km/h",
      suggestion: null,
      places: [{ lng: -43.2, lat: -22.9, label: "Linha 169 · 7 km/h" }],
      question: `A linha 169 está lenta, com mediana de 7 km/h, nesta leitura do GPS. ${ASK}`,
    });
    expect(slow.body).toMatch(
      /^A linha toda está lenta: metade dos 9 ônibus anda a 7 km\/h ou menos\./,
    );
    expect(slow.frame).toContainEqual([-43.3, -22.85]);
  });

  it("explains a slow corridor", () => {
    expect(byId(problems, "rota:lagoa")).toEqual({
      id: "rota:lagoa",
      level: "rota",
      kind: "Corredor",
      where: "Zona Sul",
      title: "Corredor Lagoa travado",
      subtitle: null,
      body: "9 dos 15 veículos neste trecho andam abaixo de 10 km/h, em 7 linhas diferentes. Quando várias linhas ficam lentas no mesmo lugar, o sinal é de problema na via, não na operação de uma linha.",
      facts: [
        { label: "Lentos", value: "60%" },
        { label: "Linhas lentas", value: "7 de 9" },
        { label: "Veículos no trecho", value: "15" },
      ],
      places: [
        {
          lng: -43.205,
          lat: -22.973,
          label: "Corredor Lagoa · 60% lentos",
          text: "Linhas lentas: 161, 409, 435, 438, 439, 473, 584",
        },
      ],
      frame: [
        [-43.21, -22.98],
        [-43.2, -22.97],
      ],
      suggestion: null,
      question: `O Corredor Lagoa (Zona Sul) tem 60% dos veículos abaixo de 10 km/h, em 7 linhas, nesta leitura do GPS. ${ASK}`,
      author: "regra",
    });
    expect(byId(problems, "rota:copacabana").places[0].text).toBe(
      "Linhas lentas: 1, 2, 3, 4, 5, 6, 7, 8 e mais 2",
    );
  });

  it("explains a region, singulars included", () => {
    const sul = byId(problems, "regional:zona-sul");
    expect(sul).toMatchObject({
      kind: "Região",
      where: "Rio de Janeiro",
      title: "Zona Sul: 2 corredores travados",
      body: "Dos 6 corredores acompanhados na região, 2 estão travados e 1 está em atenção. 23 linhas da região têm comboio ou lentidão.",
      facts: [
        { label: "Corredores travados", value: "2 de 6" },
        { label: "Em atenção", value: "1" },
        { label: "Linhas com problema", value: "23" },
      ],
      question: `A Zona Sul tem 2 corredores travados e 1 em atenção nesta leitura do GPS. ${ASK}`,
    });
    expect(sul.places.map((place) => place.label)).toEqual([
      "Corredor Copacabana",
      "Corredor Lagoa",
    ]);
    expect(sul.frame).toHaveLength(3);

    expect(byId(problems, "regional:zona-norte").body).toBe(
      "Dos 3 corredores acompanhados na região, 3 estão travados. 4 linhas da região têm comboio ou lentidão.",
    );
    const centro = byId(problems, "regional:centro");
    expect(centro.title).toBe("Centro: 1 corredor travado");
    expect(centro.body).toBe(
      "Dos 4 corredores acompanhados na região, 1 está travado e 1 está em atenção. 1 linha da região tem comboio ou lentidão.",
    );
    expect(centro.question.startsWith("O Centro tem 1 corredor travado")).toBe(true);
    // No critical corridor under it in this swarm: it pins itself.
    expect(centro.places).toEqual([{ lng: -43.2, lat: -22.9, label: "Centro", text: "Centro" }]);
  });

  it("falls back to the agent's own words when it has no findings", () => {
    expect(byId(problems, "linha:999")).toMatchObject({
      title: "Linha 999",
      body: "Relatório de um modelo, sem números",
      facts: [],
      places: [{ lng: -43.2, lat: -22.9, label: "Linha 999" }],
      frame: [[-43.2, -22.9]],
      suggestion: null,
    });
  });

  it("works from a real build, with no snapshot to look positions up in", () => {
    const lng = -43.339;
    const lat = -22.874;
    const STEP = 0.0009;
    const named = { lineName: "Madureira - Penha" };
    const reading = snapshot([
      vehicle("A1", "474", lng, lat, { speedKmh: 5, ...named }),
      vehicle("A2", "474", lng, lat + STEP, named),
      vehicle("A3", "474", lng + 0.05, lat - 0.05, named),
      vehicle("B1", "383", lng + STEP * 2, lat, { speedKmh: 5 }),
      vehicle("B2", "383", lng + 0.03, lat + 0.02),
      vehicle("C1", "621", lng - STEP * 2, lat, { speedKmh: 0 }),
    ]);
    const built = buildSwarm(reading);
    for (const source of [reading, null]) {
      const found = cityProblems(built, source);
      expect(found).toHaveLength(swarmMetrics(built).critical);
      expect(found.map((problem) => problem.id.replace(/-\d+-\d+$/, ""))).toEqual([
        "rota:madureira",
        "linha:474",
      ]);
      const corridor = found[0];
      expect(corridor.title).toBe("Corredor Madureira travado");
      expect(corridor.where).toBe("Zona Norte");
      const line = found[1];
      expect(line.title).toBe("Linha 474: comboio de 2 ônibus perto de Madureira");
      expect(line.subtitle).toBe(source ? "Madureira - Penha" : null);
      expect(line.frame).toContainEqual([lng, lat + STEP]);
      for (const problem of found) {
        expect(problem.places.length).toBeGreaterThan(0);
        expect(problem.frame.length).toBeGreaterThan(0);
      }
    }
  });
});
