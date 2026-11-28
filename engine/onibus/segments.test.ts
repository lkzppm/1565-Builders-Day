import { expect, test } from "vitest";
import { makeShape, toLat, toLon, type Gtfs, type Run, type TrackPt } from "../core.ts";
import { buildSegModel, condAt, newDayObs, observeRun, parksOf, type SegModel } from "./segments.ts";

const gtfs: Gtfs = {
  stops: new Map(),
  shapes: new Map([["ida", makeShape("ida", ["100", "r100", "0", "Centro"], [0, 0, 6000, 0], [[1, "P250", 250], [2, "P750", 750], [3, "P1250", 1250]], [])]]),
};
const seg: SegModel = { dias: [], shapes: {}, pairs: {}, speed: {}, speedGlobal: 5 };
const pt = (t: number, s: number, off = 0, m = Math.floor(t / 60) * 60): TrackPt => ({ t, m, dist: s, off, lat: toLat(off), lon: toLon(s), vel: null });
const run = (v: string, pts: TrackPt[]): Run => ({ v, shape: "ida", servico: "100", sentido: "0", modo: "", pts });
/** Parado na origem de `de` até `ate` (um registro a cada 30 s) e depois andando; mSaida é o minuto em que o servidor recebeu a saída. */
const parado = (de: number, ate: number, mSaida?: number): TrackPt[] => {
  const pts: TrackPt[] = [];
  for (let t = de; t <= ate; t += 30) pts.push(pt(t, 0));
  pts.push(pt(ate + 30, 400, 0, mSaida), pt(ate + 60, 800, 0, mSaida));
  return pts;
};

test("parksOf separa a permanência na origem e marca a saída no primeiro registro adiante", () => {
  const p = parksOf(parado(0, 120), "ida", "A");
  expect(p).toHaveLength(1);
  expect(p[0].pts.map((x) => x[0])).toEqual([0, 30, 60, 90, 120]);
  expect(p[0].tDep).toBe(150);
  expect(p[0].avDep).toBe(150);
});

test("parksOf ignora registro fora do traçado e deixa a saída em aberto quando o trecho acaba na origem", () => {
  const p = parksOf([pt(0, 0), pt(30, 0, 80), pt(60, 10)], "ida", "A");
  expect(p).toHaveLength(1);
  expect(p[0].pts.map((x) => x[0])).toEqual([0, 60]);
  expect(p[0].tDep).toBe(Infinity);
});

test("condAt monta a fila da origem só com o que já estava disponível em T", () => {
  const dia = newDayObs();
  // A chega primeiro e sai aos 270 s; a saída só chega ao servidor no minuto 600. B chega aos 60 s e fica.
  observeRun(dia, run("A", parado(0, 240, 600)), gtfs);
  observeRun(dia, run("B", [...Array(20)].map((_, i) => pt(60 + 30 * i, 5))), gtfs);
  const antes = condAt(dia, 200, seg, gtfs);
  expect([...(antes.fila.get("ida") ?? [])]).toEqual([["A", 0], ["B", 60]]);
  expect(antes.saidas.get("ida")).toBeUndefined();
  // aos 400 s A já saiu, mas o registro da saída ainda não existe para quem prevê: A continua na fila
  const semSaber = condAt(dia, 400, seg, gtfs);
  expect(semSaber.fila.get("ida")?.has("A")).toBe(true);
  expect(semSaber.saidas.get("ida")).toBeUndefined();
  const depois = condAt(dia, 601, seg, gtfs);
  expect([...(depois.fila.get("ida") ?? [])]).toEqual([["B", 60]]);
  expect(depois.saidas.get("ida")).toEqual([270]);
});

test("condAt tira da fila quem está sem registro há mais de 5 min", () => {
  const dia = newDayObs();
  observeRun(dia, run("A", [pt(0, 0), pt(30, 0)]), gtfs);
  expect(condAt(dia, 300, seg, gtfs).fila.get("ida")?.has("A")).toBe(true);
  expect(condAt(dia, 400, seg, gtfs).fila.get("ida")).toBeUndefined();
});

test("buildSegModel guarda a permanência típica na origem a partir de 3 observações", () => {
  const dia = newDayObs();
  for (const [v, ate] of [["A", 120], ["B", 240], ["C", 360]] as const) observeRun(dia, run(v, parado(0, ate)), gtfs);
  expect(buildSegModel([dia]).dwell?.ida?.[0]).toBe(270);
  const pouco = newDayObs();
  observeRun(pouco, run("A", parado(0, 120)), gtfs);
  expect(buildSegModel([pouco]).dwell?.ida).toBeUndefined();
});
