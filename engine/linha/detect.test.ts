// Testes das funções puras do nível Linha, com dados pequenos embutidos (não dependem de data/).
import { expect, test } from "vitest";
import { makeShape } from "../core.ts";
import type { Gtfs } from "../core.ts";
import { cruzamentosNoPonto } from "./detect.ts";
import type { DadosLinha, VeicLinha } from "./detect.ts";

// traçado reto de 2 km no eixo x, um ponto a cada 500 m; o ponto de índice 2 fica em x = 1000
const ida = makeShape("ida", ["100", "r100", "0", "Centro"], [0, 0, 2000, 0], [[1, "p0", 0], [2, "p1", 500], [3, "p2", 1000], [4, "p3", 1500], [5, "p4", 2000]], []);
const gtfs: Gtfs = { stops: new Map(), shapes: new Map([[ida.id, ida]]) };

type Reg = [t: number, k: number, x: number, y: number, sh: number];
const veic = (v: string, rs: Reg[]): VeicLinha => ({ v, t: rs.map((r) => r[0]), k: rs.map((r) => r[1]), dist: rs.map(() => -1), sh: rs.map((r) => r[4]), x: rs.map((r) => r[2]), y: rs.map((r) => r[3]) });
const linha = (...vs: VeicLinha[]): DadosLinha => ({ servico: "100", fonte: "teste", shapes: ["ida", "volta"], veics: new Map(vs.map((v) => [v.v, v])), passagens: [], evVeic: [], tMin: 0, tMax: 0 });

test("cruzamento do ponto é medido na posição mesmo com shape_id alternando a cada registro", () => {
  const l = linha(veic("A", [[0, 120, 700, 5, 0], [30, 120, 900, 5, 1], [60, 120, 1100, 5, 0], [90, 120, 1300, 5, 1]]));
  const cz = cruzamentosNoPonto(l, gtfs, ida, 2, -1, 1000, 120);
  expect(cz).toHaveLength(1);
  expect(cz[0].v).toBe("A");
  expect(cz[0].t).toBeCloseTo(45, 5);
  expect(cz[0].lateral).toBeCloseTo(5, 5);
});

test("veículo no sentido contrário, parado no ponto ou longe da via não conta como cruzamento", () => {
  const contrario = veic("B", [[0, 120, 1300, 5, 0], [30, 120, 1100, 5, 0], [60, 120, 900, 5, 0], [90, 120, 700, 5, 0]]);
  const parado = veic("C", [[0, 120, 995, 3, 0], [30, 120, 1004, 3, 0], [60, 120, 996, 3, 0], [90, 120, 1005, 3, 0]]);
  const outraRua = veic("D", [[0, 120, 700, 200, 0], [30, 120, 900, 200, 0], [60, 120, 1100, 200, 0], [90, 120, 1300, 200, 0]]);
  expect(cruzamentosNoPonto(linha(contrario, parado, outraRua), gtfs, ida, 2, -1, 1000, 120)).toEqual([]);
});

test("cruzamento só existe quando os dois registros do par estão disponíveis no tick", () => {
  const l = linha(veic("A", [[0, 60, 700, 0, 0], [30, 60, 900, 0, 0], [60, 180, 1100, 0, 0], [90, 180, 1300, 0, 0]]));
  expect(cruzamentosNoPonto(l, gtfs, ida, 2, -1, 1000, 120)).toEqual([]);
  expect(cruzamentosNoPonto(l, gtfs, ida, 2, -1, 1000, 180)).toHaveLength(1);
});

test("janela (t0, t1) e o veículo da última passagem: só vale cruzamento de outra volta", () => {
  const l = linha(veic("A", [[0, 120, 700, 0, 0], [30, 120, 900, 0, 0], [60, 120, 1100, 0, 0], [90, 120, 1300, 0, 0]]));
  expect(cruzamentosNoPonto(l, gtfs, ida, 2, 50, 1000, 120)).toEqual([]);
  expect(cruzamentosNoPonto(l, gtfs, ida, 2, -1, 40, 120)).toEqual([]);
  expect(cruzamentosNoPonto(l, gtfs, ida, 2, -1, 1000, 120, { v: "A", desde: 300 })).toEqual([]);
  expect(cruzamentosNoPonto(l, gtfs, ida, 2, -1, 1000, 120, { v: "Z", desde: 300 })).toHaveLength(1);
});
