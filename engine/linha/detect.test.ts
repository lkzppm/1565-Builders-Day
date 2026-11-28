// Testes das funções puras do nível Linha, com dados pequenos embutidos (não dependem de data/).
import { expect, test } from "vitest";
import { makeShape, toLat, toLon } from "../core.ts";
import type { Gtfs, Run } from "../core.ts";
import { knowTick, passagensDoTrecho, semAtrasados } from "./base.ts";
import type { HistShape } from "./base.ts";
import { COMBOIO_HEADWAY_MIN_S, cruzamentosNoPonto, DESVIO_HABITUAL, detectarDesvio, detectarParado, referenciasComboio } from "./detect.ts";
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

// ---- desvio: 6 registros no traçado (x de 100 a 600), depois 6 registros 400 m ao norte, andando
const variante = makeShape("variante", ["100", "r100", "0", "Centro"], [0, 400, 2000, 400], [[1, "v0", 0], [2, "v1", 2000]], []);
const corrida: Run = {
  v: "A", shape: "ida", servico: "100", sentido: "0", modo: "onibus",
  pts: Array.from({ length: 12 }, (_, i) => ({ t: 30 * i, m: 60 * Math.floor(i / 2), dist: i < 6 ? 100 * (i + 1) : 600, off: i < 6 ? 0 : 400, lat: toLat(i < 6 ? 0 : 400), lon: toLon(100 * (i + 1)), vel: 30 })),
};
const perfil = (desvioHab?: number[]): HistShape => ({ refIdx: 2, nPass: 0, hwMed: null, seg: [], segN: [], tempoSentido: null, desvioHab });

test("desvio: afastamento do traçado em movimento vira um candidato com o trecho de saída", () => {
  const ev = detectarDesvio(corrida, ida, { gtfs, hist: {} }, "teste");
  expect(ev).toHaveLength(1);
  expect(ev[0].ref_m).toBe(600);
  expect(ev[0].confianca).toBeCloseTo(0.6, 5);
});

test("desvio: posição em cima de outro traçado do mesmo serviço não é desvio", () => {
  const comVariante: Gtfs = { stops: new Map(), shapes: new Map([[ida.id, ida], [variante.id, variante]]) };
  expect(detectarDesvio(corrida, ida, { gtfs: comVariante, hist: {} }, "teste")).toEqual([]);
});

test("desvio: saída em trecho que se repete no histórico perde confiança em vez de ganhar", () => {
  const habitual = detectarDesvio(corrida, ida, { gtfs, hist: { ida: perfil([2]) } }, "teste");
  expect(habitual[0].confianca).toBeCloseTo(0.6 - DESVIO_HABITUAL, 5);
  expect(habitual[0].descricao).toContain("histórico");
  const emOutroTrecho = detectarDesvio(corrida, ida, { gtfs, hist: { ida: perfil([7]) } }, "teste");
  expect(emOutroTrecho[0].confianca).toBeCloseTo(0.6, 5);
});

test("comboio: a referência é o menor entre planejado, histórico e mediana do dia", () => {
  // planejado folgado, mas a linha roda colada no histórico: fica abaixo do mínimo e não alerta
  const colada = referenciasComboio(600, 125, [100, 140, 130]);
  expect(colada[0]).toEqual({ s: 125, nome: "mediana histórica do ponto" });
  expect(colada[0].s).toBeLessThan(COMBOIO_HEADWAY_MIN_S);
  expect(referenciasComboio(600, 480, [500, 520, 300, 700])[0].nome).toBe("mediana histórica do ponto");
  // menos de 3 intervalos no dia não formam mediana
  expect(referenciasComboio(600, null, [60, 70]).map((r) => r.nome)).toEqual(["planejado"]);
  expect(referenciasComboio(null, null, [])).toEqual([]);
});

// ---- parado: anda de x = 100 a 1000 e fica 9 min parado em x = 1000, no meio do traçado
const paradoNoMeio: Run = {
  v: "A", shape: "ida", servico: "100", sentido: "0", modo: "onibus",
  pts: Array.from({ length: 28 }, (_, i) => ({ t: 30 * i, m: 60 * Math.floor(i / 2), dist: Math.min(1000, 100 * (i + 1)), off: 0, lat: toLat(0), lon: toLon(Math.min(1000, 100 * (i + 1))), vel: 0 })),
};

test("parado em rota vira candidato, mas não junto ao extremo do traçado de outra linha", () => {
  expect(detectarParado(paradoNoMeio, ida, { gtfs, hist: {} }, "teste")).toHaveLength(1);
  // outra linha termina a 40 m de onde o veículo está parado: ali é terminal ou ponto de regulagem
  const outra = makeShape("outra", ["200", "r200", "0", "Bairro"], [1040, 3000, 1040, 0], [[1, "o0", 0], [2, "o1", 3000]], []);
  const comOutra: Gtfs = { stops: new Map(), shapes: new Map([[ida.id, ida], [outra.id, outra]]) };
  expect(detectarParado(paradoNoMeio, ida, { gtfs: comOutra, hist: {} }, "teste")).toEqual([]);
});

// ---- causalidade: um registro do meio chega 3 min depois dos vizinhos
test("registro que chega depois de outro mais novo fica de fora, e o conhecido em cada tick é um prefixo", () => {
  const pts = [{ t: 0, m: 0 }, { t: 30, m: 0 }, { t: 60, m: 240 }, { t: 90, m: 60 }, { t: 120, m: 120 }];
  const limpo = semAtrasados(pts);
  expect(limpo.map((p) => p.t)).toEqual([0, 30, 90, 120]);
  const ks = limpo.map((p) => knowTick(p.t, p.m));
  expect(ks).toEqual([...ks].sort((a, b) => a - b));
  // sem atrasado nenhum, devolve a mesma sequência
  expect(semAtrasados(limpo)).toBe(limpo);
});

test("passagem calculada no lote é a mesma que o tempo real calcula quando ela fica disponível", () => {
  const reg = (t: number, m: number, dist: number) => ({ t, m, dist, off: 0, lat: toLat(0), lon: toLon(dist), vel: 30 });
  // o registro de t = 60 (dist 950) só chega no minuto 240; os vizinhos chegam antes e já cruzam o ponto de x = 1000
  const todos = [reg(0, 0, 700), reg(30, 0, 850), reg(60, 240, 950), reg(90, 60, 1100), reg(120, 120, 1300)];
  const corridaDe = (pts: typeof todos): Run => ({ v: "A", shape: "ida", servico: "100", sentido: "0", modo: "onibus", pts: semAtrasados(pts) });
  const noLote = passagensDoTrecho(corridaDe(todos), ida, 0).find((p) => p.idx === 2);
  const T = 120; // primeiro tick em que o par (850, 1100) está disponível
  const noTempoReal = passagensDoTrecho(corridaDe(todos.filter((p) => knowTick(p.t, p.m) <= T)), ida, 0).find((p) => p.idx === 2);
  expect(noTempoReal).toBeDefined();
  expect(noLote?.k).toBe(T);
  expect(noLote?.t).toBeCloseTo(noTempoReal?.t ?? Number.NaN, 6);
});
