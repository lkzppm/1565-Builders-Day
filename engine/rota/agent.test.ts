import { expect, it } from "vitest";
import { corredoresLentos, relatoriosRota } from "./agent.ts";
import type { Instante } from "./segments.ts";

// One slow stretch A -> B (typical 60 s). `passagens` is [line, seconds taken].
function corredor(passagens: [string, number][]): Instante {
  const T = 10_000;
  const trav = passagens.map(([, dt], c) => ({ e: 0, t1: T - 100, dt, av: T - 50, c }));
  const linhas = [...new Set(passagens.map(([l]) => l))];
  return {
    T,
    op: { janela: 1200, k: 4, vizinhos: false },
    g: {
      arestas: [{ a: "A", b: "B", med: 60, n: 20, len: 500, linhas }],
      saidas: new Map(),
      diasTipico: ["d"],
      gtfs: { stops: new Map() },
    },
    d: {
      porAresta: new Map([[0, trav]]),
      corridas: passagens.map(([servico]) => ({ v: "v", shape: "s", servico, pts: [] })),
    },
    tempo: () => ({
      e: 0, id: "A>B", tipico: 60, vivo: 400, indice: 3, n: trav.length, linhasObs: linhas,
      fonte: "vivo",
    }),
  } as unknown as Instante;
}
const duas = (linha: string, dt: number): [string, number][] => [
  [linha, dt],
  [linha, dt],
];

it("does not ask for a corridor warning when the other lines only pass by", () => {
  const ins = corredor([...duas("1", 600), ...duas("2", 60), ...duas("3", 62)]);
  expect(corredoresLentos(ins).corredores[0].linhasLentas).toEqual(["1"]);
  expect(relatoriosRota(ins).corredores[0].pedidos).toEqual([]);
});

it("asks when three lines are slow each, and names only them", () => {
  const ins = corredor([...duas("1", 200), ...duas("2", 150), ...duas("3", 120), ...duas("4", 60)]);
  const [rel] = relatoriosRota(ins).corredores;
  expect(rel.metricas.linhas_lentas).toBe("1,2,3");
  expect(rel.pedidos[0].acao).toContain("(1, 2, 3)");
});

it("does not judge a line on a single passage", () => {
  const ins = corredor([["1", 600], ...duas("2", 600), ...duas("3", 600)]);
  expect(corredoresLentos(ins).corredores[0].linhasLentas).toEqual(["2", "3"]);
});
