import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BusLine, BusLinePath } from "@/lib/traffic/bus-lines";
import { decodeBusLines } from "@/lib/traffic/bus-lines";
import { METRO_LINES, pointOnTrack } from "@/lib/traffic/metro";
import { networkBuildCount } from "./network";
import { AVISO_SEM_CAMINHO, metroRunning, planLight } from "./plan";
import { EAST, line, NOW, place, reading, vehicle, WEST } from "./test-fixtures";
import type { Opcao, Plano } from "./types";

const busOptions = (plan: Plano) => plan.opcoes.filter((option) => option.linhas.length);
const ride = (option: Opcao, n = 0) => option.pernas.filter((perna) => perna.tipo === "onibus")[n];

describe("planLight", () => {
  const line100 = line("100", EAST, WEST);

  it("finds a direct line in the right direction and not the reverse", () => {
    const plan = planLight(place(500, 60, "Origem"), place(5500, 60), NOW, {
      snapshot: null,
      previous: null,
      busLines: line100,
    });
    expect(busOptions(plan).map((option) => option.id)).toEqual(["100:0"]);
    const leg = ride(plan.opcoes[0]);
    expect(leg.servico).toBe("100");
    expect(leg.modo).toBe("onibus");
    // Boarding comes before alighting: the ridden stretch heads east.
    const path = leg.tracado ?? [];
    expect(path[0][0]).toBeLessThan(path[path.length - 1][0]);
    expect(plan.opcoes[0].pernas.map((perna) => perna.tipo)).toEqual(["a_pe", "onibus", "a_pe"]);
    expect(plan.opcoes[0].pernas[0].de_nome).toBe("Origem");
    expect(plan.opcoes[0].pernas[2].para_nome).toBe("Destino");
    expect(leg.de_nome).toMatch(/^Perto de /);
    expect(leg.metodo_eta).toBe("tracado-velocidade-v0");
  });

  it("finds a transfer when no line goes all the way", () => {
    const lines = [
      ...line("200", [
        [0, 0],
        [3000, 0],
      ]),
      ...line("300", [
        [3100, -300],
        [3100, 5000],
      ]),
    ];
    const plan = planLight(place(200, 60), place(3150, 4500), NOW, {
      snapshot: null,
      previous: null,
      busLines: lines,
    });
    const option = busOptions(plan)[0];
    expect(option.linhas).toEqual(["200", "300"]);
    expect(option.baldeacoes).toBe(1);
    expect(option.id).toBe("200:0+300:0");
    expect(option.pernas.map((perna) => perna.tipo)).toEqual([
      "a_pe",
      "onibus",
      "a_pe",
      "onibus",
      "a_pe",
    ]);
    // The transfer walk is short, and it leaves at least the 60 s of slack before the second bus.
    expect(option.pernas[2].metros).toBeLessThanOrEqual(250);
    const off = Date.parse(option.pernas[1].fim);
    const on = Date.parse(option.pernas[3].inicio);
    expect(on - off).toBeGreaterThanOrEqual((option.pernas[2].duracao_s + 60) * 1000 - 1000);
  });

  it("offers the walk up to about an hour, says when nothing connects, and refuses outside Rio", () => {
    const data = { snapshot: null, previous: null, busLines: line100 };
    const close = planLight(place(500, 60), place(1200, 60), NOW, data);
    expect(close.opcoes.some((option) => option.id === "a-pe" && option.pernas.length === 1)).toBe(
      true,
    );
    // 3 km in a straight line is 52 minutes at the engine's pace: still offered, one leg, no line.
    const far = planLight(place(500, 60), place(3500, 60), NOW, data);
    const walk = far.opcoes.find((option) => option.id === "a-pe");
    expect(walk?.linhas).toEqual([]);
    expect(walk?.pernas[0].metros).toBe(3000);
    expect(walk?.duracao_s).toBe(Math.round((3000 * 1.25) / 1.2));
    // The walk is listed beside the rides, never instead of one, and by arrival alone: a ride that
    // gets there first stays ahead of it even with no vehicle in sight.
    expect(far.opcoes.filter((option) => option.id !== "a-pe").length).toBeGreaterThan(0);
    expect(far.opcoes[0].confianca).toBe("baixa");
    expect(far.opcoes[0].chegada_s).toBeLessThan(walk?.chegada_s ?? 0);
    expect(far.opcoes.at(-1)?.id).toBe("a-pe");

    const nowhere = planLight(place(500, 60), place(500, 5000), NOW, data);
    expect(nowhere.opcoes).toEqual([]);
    expect(nowhere.avisos).toEqual([AVISO_SEM_CAMINHO]);

    const outside = planLight({ ...place(0, 0), lng: -44.2 }, place(5500, 60), NOW, data);
    expect(outside.opcoes).toEqual([]);
    expect(outside.avisos.join(" ")).toMatch(/fora da cidade/);
  });

  it("waits for the tracked vehicle upstream, heading its way, that the person can catch", () => {
    const snapshot = reading([
      vehicle("certo", "100", 1000, 10, { bearing: 90 }),
      vehicle("contramao", "100", 2000, 10, { bearing: 270 }),
      vehicle("passou", "100", 3500, 10, { bearing: 90 }),
      vehicle("sem-rumo", "100", 2500, 10, { bearing: null }),
      // 100 m before the boarding place at 20 km/h: there in 18 s, before the person walks there.
      vehicle("cedo-demais", "100", 2900, 10, { bearing: 90 }),
    ]);
    const plan = planLight(place(3000, 60), place(5800, 60), NOW, {
      snapshot,
      previous: null,
      busLines: line100,
    });
    const option = busOptions(plan)[0];
    const leg = ride(option);
    expect(leg.id_veiculo).toBe("certo");
    expect(leg.fonte_espera).toBe("veiculo_observado");
    // 2000 m at the feed's 20 km/h.
    expect(Date.parse(leg.inicio) / 1000 - NOW).toBeCloseTo(360, -1);
    expect(option.confianca).toBe("alta");
    expect(option.observado).toBe(true);
    expect(option.explicacao).toBe("100 direto, veículo a 6 min.");
  });

  it("measures a vehicle's speed between readings, clamped to 8..40 km/h", () => {
    const previous = reading([vehicle("v", "100", 800, 10, { timestamp: NOW - 20 })], NOW - 20);
    const snapshot = reading([vehicle("v", "100", 1000, 10)]);
    const plan = planLight(place(3000, 60), place(5800, 60), NOW, {
      snapshot,
      previous,
      busLines: line100,
    });
    // 200 m in 20 s is 36 km/h: 2000 m to go take 200 s.
    expect(Date.parse(ride(busOptions(plan)[0]).inicio) / 1000 - NOW).toBeCloseTo(200, 0);

    const fast = reading([vehicle("v", "100", 0, 10, { timestamp: NOW - 20 })], NOW - 20);
    const clamped = planLight(place(3000, 60), place(5800, 60), NOW, {
      snapshot,
      previous: fast,
      busLines: line100,
    });
    // 1000 m in 20 s would be 180 km/h: clamped to 40.
    expect(Date.parse(ride(busOptions(clamped)[0]).inicio) / 1000 - NOW).toBeCloseTo(180, 0);
  });

  it("rides at the direction's median speed, else the city's", () => {
    const snapshot = reading([
      vehicle("a", "100", 100, 10, { speedKmh: 18 }),
      vehicle("b", "100", 200, 10, { speedKmh: 36 }),
      vehicle("c", "100", 300, 10, { speedKmh: 30 }),
      vehicle("other", "999", 0, 3000, { speedKmh: 12 }),
    ]);
    const data = { snapshot, previous: null, busLines: line100 };
    const leg = ride(busOptions(planLight(place(500, 60), place(5500, 60), NOW, data))[0]);
    // 5000 m at the median 30 km/h.
    expect(leg.duracao_s).toBeCloseTo(600, -1);

    const city = reading([
      vehicle("x", "999", 0, 3000, { speedKmh: 12 }),
      vehicle("y", "999", 0, 3000, { speedKmh: 24 }),
    ]);
    const alone = ride(
      busOptions(planLight(place(500, 60), place(5500, 60), NOW, { ...data, snapshot: city }))[0],
    );
    // 5000 m at the city's median, 18 km/h.
    expect(alone.duracao_s).toBeCloseTo(1000, -1);
    expect(alone.id_veiculo).toBeNull();
    expect(alone.fonte_espera).toBe("intervalo_observado");
    expect(alone.intervalo_s).toBeNull();
    expect(alone.espera_s).toBe(0);
  });

  it("sends an option without a vehicle on the way to the end, as low confidence", () => {
    const lines = [
      ...line100,
      ...line("500", [
        [0, 100],
        [6000, 100],
      ]),
    ];
    // Only line 500 has a vehicle on the way; line 100 is faster but untracked.
    const snapshot = reading([vehicle("lento", "500", 0, 110, { speedKmh: 8 })]);
    const plan = planLight(place(500, 60), place(5500, 60), NOW, {
      snapshot,
      previous: null,
      busLines: lines,
    });
    const options = busOptions(plan);
    expect(options.map((option) => option.linhas[0])).toEqual(["500", "100"]);
    expect(options[1].confianca).toBe("baixa");
  });

  it("boards a vehicle still finishing the other direction at the shared terminal", () => {
    const snapshot = reading([vehicle("volta", "100", 300, 10, { bearing: 270 })]);
    const plan = planLight(place(200, 60), place(5500, 60), NOW, {
      snapshot,
      previous: null,
      busLines: line100,
    });
    expect(ride(busOptions(plan)[0]).id_veiculo).toBe("volta");
  });

  it("keeps ids across readings and reuses the network", () => {
    const builds = networkBuildCount();
    const a = planLight(place(500, 60), place(5500, 60), NOW, {
      snapshot: reading([vehicle("v1", "100", 100, 10)]),
      previous: null,
      busLines: line100,
    });
    const b = planLight(place(500, 60), place(5500, 60), NOW + 20, {
      snapshot: reading([vehicle("v2", "100", 50, 10, { timestamp: NOW + 15 })], NOW + 20),
      previous: null,
      busLines: line100,
    });
    expect(a.opcoes.map((o) => o.id)).toEqual(b.opcoes.map((o) => o.id));
    expect(networkBuildCount()).toBe(builds);
  });
});

/** Saturday 2026-11-28, 14:00 and 03:00 in Rio (UTC-3). */
const SATURDAY_14 = Date.UTC(2026, 10, 28, 17) / 1000;
const SATURDAY_03 = Date.UTC(2026, 10, 28, 6) / 1000;

const station = (line: number, name: string) => {
  const metro = METRO_LINES[line];
  const found = metro.stations.find((item) => item.name.startsWith(name));
  if (!found) throw new Error(name);
  const point = [0, 0, 0];
  pointOnTrack(metro, found.at, point);
  return { lng: point[0], lat: point[1] };
};
const typed = (at: { lng: number; lat: number }, label: string) => ({
  ...at,
  label,
  source: "typed" as const,
  at: SATURDAY_14,
});

describe("planLight with the metro", () => {
  const central = typed(station(0, "Central"), "Central do Brasil");
  const siqueira = typed(station(0, "Siqueira Campos"), "Siqueira Campos");

  it("rides the metro from station to station, timed by the timetable", () => {
    const plan = planLight(central, siqueira, SATURDAY_14, {
      snapshot: null,
      previous: null,
      busLines: [],
    });
    const option = plan.opcoes[0];
    expect(option.linhas).toEqual(["L1"]);
    expect(option.id).toBe("L1:0");
    expect(option.observado).toBe(false);
    expect(option.confianca).toBe("media");
    expect(option.explicacao).toBe("Metrô Linha 1, trem a cada 5 min (grade horária).");
    const leg = ride(option);
    expect(leg).toMatchObject({
      tipo: "onibus",
      modo: "metro",
      servico: "L1",
      shape: "L1:0",
      destino: "General Osório",
      de_nome: "Estação Central do Brasil",
      para_nome: "Estação Siqueira Campos",
      id_veiculo: null,
      veiculo: null,
      fonte_espera: "intervalo_planejado",
      intervalo_s: 300,
      espera_s: 150,
      metodo_eta: "grade-horaria",
    });
    // Track meters at 40 km/h plus 25 s at each of the 10 stations in between.
    const l1 = METRO_LINES[0];
    const meters =
      (l1.stations.find((s) => s.name.startsWith("Siqueira"))?.at ?? 0) -
      (l1.stations.find((s) => s.name.startsWith("Central"))?.at ?? 0);
    expect(leg.duracao_s).toBeCloseTo(meters / (40 / 3.6) + 10 * 25, -1);
    // The ridden stretch is the track in travel order, from station to station.
    const path = leg.tracado ?? [];
    expect(path[0][1]).toBeGreaterThan(path[path.length - 1][1]);
  });

  it("takes a bus to the metro", () => {
    const uruguai = station(0, "Uruguai");
    const entry: BusLine = {
      line: "900",
      name: "Alfa - Beta",
      mode: "onibus",
      paths: [
        [
          [uruguai.lng - 0.05, uruguai.lat],
          [uruguai.lng, uruguai.lat + 0.001],
        ],
      ],
    };
    const busLines: BusLinePath[] = [{ line: entry, path: entry.paths[0] }];
    const from = typed({ lng: uruguai.lng - 0.049, lat: uruguai.lat + 0.0005 }, "Origem");
    const plan = planLight(from, central, SATURDAY_14, {
      snapshot: null,
      previous: null,
      busLines,
    });
    const option = plan.opcoes.find((item) => item.linhas.join() === "900,L1");
    expect(option).toBeDefined();
    expect(option?.baldeacoes).toBe(1);
    expect(ride(option as Opcao, 1)).toMatchObject({ modo: "metro", de_nome: "Estação Uruguai" });
    expect((option as Opcao).pernas[2].metros).toBeLessThanOrEqual(250);
  });

  it("leaves the metro out when it is closed", () => {
    expect(metroRunning(SATURDAY_14).has("L1")).toBe(true);
    expect(metroRunning(SATURDAY_03).size).toBe(0);
    const plan = planLight(central, siqueira, SATURDAY_03, {
      snapshot: null,
      previous: null,
      busLines: [],
    });
    expect(
      plan.opcoes.some((option) => option.pernas.some((perna) => perna.modo === "metro")),
    ).toBe(false);
    expect(plan.avisos).toEqual([AVISO_SEM_CAMINHO]);
  });
});

describe("planLight on the real paths", () => {
  const busLines = decodeBusLines(JSON.parse(readFileSync("public/data/bus-lines.json", "utf8")));
  const real = (lng: number, lat: number, label: string) => ({
    lng,
    lat,
    label,
    source: "typed" as const,
    at: NOW,
  });
  const meters = (a: [number, number], b: [number, number]) =>
    Math.hypot((a[0] - b[0]) * 102_550, (a[1] - b[1]) * 111_320);

  for (const [from, to] of [
    [real(-43.1912, -22.9035, "Central do Brasil"), real(-43.186, -22.971, "Copacabana")],
    [real(-43.339, -22.874, "Madureira"), real(-43.365, -23.0, "Barra da Tijuca")],
  ]) {
    it(`plans ${from.label} to ${to.label} with legs that join up, fast`, () => {
      const data = { snapshot: null, previous: null, busLines };
      planLight(from, to, NOW, data);
      const started = performance.now();
      const plan = planLight(from, to, NOW, data);
      expect(performance.now() - started).toBeLessThan(400);
      expect(busOptions(plan).length).toBeGreaterThan(0);
      for (const option of plan.opcoes) {
        const legs = option.pernas.map((perna) => perna.tracado ?? []);
        expect(meters(legs[0][0], [from.lng, from.lat])).toBeLessThan(1);
        for (let i = 1; i < legs.length; i++)
          expect(meters(legs[i][0], legs[i - 1][legs[i - 1].length - 1])).toBeLessThan(5);
        const end = legs[legs.length - 1];
        expect(meters(end[end.length - 1], [to.lng, to.lat])).toBeLessThan(1);
        expect(option.duracao_s).toBe(option.chegada_s - NOW);
      }
    });
  }

  it("takes the metro from Central do Brasil to Copacabana on a Saturday afternoon", () => {
    const from = real(-43.1912, -22.9035, "Central do Brasil");
    const to = real(-43.186, -22.971, "Copacabana");
    const data = { snapshot: null, previous: null, busLines };
    planLight(from, to, SATURDAY_14, data);
    const started = performance.now();
    const plan = planLight(from, to, SATURDAY_14, data);
    expect(performance.now() - started).toBeLessThan(400);
    const metro = plan.opcoes.filter((option) =>
      option.pernas.some((perna) => perna.modo === "metro"),
    );
    expect(metro.length).toBeGreaterThan(0);
  });
});
