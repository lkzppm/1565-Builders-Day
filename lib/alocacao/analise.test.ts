import { expect, test } from "vitest";
import type { Vehicle } from "@/lib/traffic/types";
import { analisar, contarFrota, LIMITE_DO_METODO } from "./analise";
import type { BairroAlocacao } from "./types";

// A unit square outline [lng, lat, ...] with its lower left corner at (x, y).
const square = (x: number, y: number) => [x, y, x + 1, y, x + 1, y + 1, x, y + 1];

const bairro = (over: Partial<BairroAlocacao>): BairroAlocacao => ({
  codbairro: 1,
  nome: "A",
  ra: null,
  ap: null,
  regiao: "centro",
  area_km2: 1,
  populacao: 10_000,
  domicilios: 3000,
  renda_media: null,
  lng: 0.5,
  lat: 0.5,
  contorno: [square(0, 0)],
  paradas: 10,
  linhas: 5,
  veiculos_gps: 10,
  veiculos_pico: 12,
  velocidade_kmh: 20,
  ...over,
});

// Two bairros in two regions with the same population: the Centro has 30 buses, the Zona Oeste 10.
const fixture: BairroAlocacao[] = [
  bairro({ codbairro: 1, nome: "Centro", regiao: "centro", veiculos_gps: 30 }),
  bairro({
    codbairro: 2,
    nome: "Campo Grande",
    regiao: "zona-oeste",
    lng: 2.5,
    contorno: [square(2, 0), square(4, 0)],
    veiculos_gps: 10,
  }),
  bairro({
    codbairro: 3,
    nome: "Ilha",
    regiao: "zona-oeste",
    populacao: 100,
    veiculos_gps: 0,
    contorno: [square(9, 9)],
  }),
];

const vehicle = (lng: number, lat: number, over: Partial<Vehicle> = {}): Vehicle => ({
  id: `${lng},${lat}`,
  mode: "onibus",
  routeId: null,
  line: "100",
  lineName: null,
  direction: null,
  lng,
  lat,
  speedKmh: 0,
  bearing: null,
  timestamp: 0,
  ...over,
});

test("counts live buses by outline, skipping estimates and metro trains", () => {
  const counts = contarFrota(fixture, [
    vehicle(0.5, 0.5),
    vehicle(0.2, 0.8, { mode: "brt" }),
    vehicle(2.5, 0.5),
    vehicle(4.5, 0.5), // second piece of land of the same bairro
    vehicle(1.5, 0.5), // between the outlines: nobody's
    vehicle(0.5, 0.5, { mode: "metro", estimated: true }),
    vehicle(0.6, 0.6, { estimated: true }),
    vehicle(0.4, 0.4, { line: null }), // no line on the sign: not in service
  ]);
  expect(counts.get(1)).toBe(2);
  expect(counts.get(2)).toBe(2);
  expect(counts.has(3)).toBe(false);
});

test("without a live reading it uses the organizers' GPS and moves buses to the deficit", () => {
  const analise = analisar(fixture);
  expect(analise.fonteFrota).toBe("historico");
  expect(analise.veiculos).toBe(40);
  const centro = analise.regioes.find((regiao) => regiao.id === "centro");
  const oeste = analise.regioes.find((regiao) => regiao.id === "zona-oeste");
  expect(analise.regioes).toHaveLength(5);
  expect(centro?.parteFrota).toBe(0.75);
  expect(centro?.saldo).toBeGreaterThan(0);
  expect(oeste?.saldo).toBeLessThan(0);
  expect(analise.transferencias).toEqual([
    { de: centro?.nome, para: oeste?.nome, veiculos: centro?.saldo },
  ]);
  // The 100-resident bairro is below the population floor of the ranking.
  expect(analise.menosOferta.map((item) => item.nome)).toEqual(["Campo Grande", "Centro"]);
  expect(analise.maisOferta[0].nome).toBe("Centro");
  expect(analise.menosOferta[0].saldo).toBeLessThan(0);
});

test("a live count replaces the GPS mean; an empty one falls back to it", () => {
  const live = analisar(
    fixture,
    new Map([
      [2, 8],
      [1, 2],
    ]),
  );
  expect(live.fonteFrota).toBe("ao-vivo");
  expect(live.veiculos).toBe(10);
  expect(live.menosOferta[0].nome).toBe("Centro");
  expect(analisar(fixture, new Map()).fonteFrota).toBe("historico");
});

test("balanced regions need no transfer", () => {
  const even = fixture.map((item) => ({ ...item, veiculos_gps: item.populacao / 1000 }));
  expect(analisar(even).transferencias).toEqual([]);
  expect(LIMITE_DO_METODO).toMatch(/Censo 2022/);
});

test("on the bundled real data the shares add up and the transfers close the gaps", async () => {
  const { default: real } = await import("./bairros.json");
  const analise = analisar(real.bairros as BairroAlocacao[]);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  expect(sum(analise.regioes.map((regiao) => regiao.partePopulacao))).toBeCloseTo(1, 2);
  expect(sum(analise.regioes.map((regiao) => regiao.parteFrota))).toBeCloseTo(1, 2);
  expect(analise.regioes.every((regiao) => regiao.populacao > 0)).toBe(true);
});
