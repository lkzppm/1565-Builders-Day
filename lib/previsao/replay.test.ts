import { expect, test } from "vitest";
import {
  arrivedAt,
  formatClock,
  formatDuration,
  indexReplay,
  minutesUntil,
  percent,
  type ReplayDoc,
  scoreAt,
  tickIndexAt,
  upcomingAt,
} from "./replay";

// Two vehicles, two stops, three ticks a minute apart, window starting at 13:00Z (10:00 in Rio).
const doc: ReplayDoc = {
  versao: 1,
  linha: "000",
  nome: "A - B",
  dia: "2026-11-21",
  inicio: Date.UTC(2026, 10, 21, 13, 0, 0) / 1000,
  fim: Date.UTC(2026, 10, 21, 14, 30, 0) / 1000,
  passo: 60,
  modelo: {
    metodo: "trechos+gbm",
    treino: ["2026-11-07", "2026-11-14"],
    amostras: 0,
    arvores: 0,
    faixas: [],
  },
  sentidos: [{ shape: "s", destino: "B", pontos: [0, 1] }],
  pontos: [
    ["p0", "Ponto zero", -22.9, -43.2],
    ["p1", "Ponto um", -22.91, -43.21],
  ],
  veiculos: ["V0", "V1"],
  ticks: [
    // V0 to stop 0 in 200 s (band 150..260), V1 to stop 0 in 900 s, V0 to stop 1 in 500 s
    [60, [0, 0, 200, 150, 260, 1, 0, 900, 700, 1100, 0, 1, 500, 400, 650]],
    // V0 to stop 0 in 100 s, V1 to stop 0 in 400 s
    [120, [0, 0, 100, 60, 150, 1, 0, 400, 300, 520]],
    // V0 passed stop 0; V1 to stop 0 in 380 s
    [180, [1, 0, 380, 300, 480]],
  ],
  chegadas: [
    // V0 reached stop 0 at 250: tick 60 predicted 260 (10 s late), tick 120 predicted 220 (30 s early)
    [0, 0, 250],
    // V1 reached stop 0 at 800: 960 (160 s off), 520 (280 s off), 560 (240 s off)
    [1, 0, 800],
    // V0 reached stop 1 only at 1500, more than 20 min after tick 60: no known answer
    [0, 1, 1500],
  ],
};
const index = indexReplay(doc);

test("finds the last tick made at or before the simulated instant", () => {
  expect(tickIndexAt(doc, 59)).toBe(-1);
  expect(tickIndexAt(doc, 60)).toBe(0);
  expect(tickIndexAt(doc, 179)).toBe(1);
  expect(tickIndexAt(doc, 5000)).toBe(2);
});

test("lists the buses expected at the stop from the latest prediction, soonest first", () => {
  expect(upcomingAt(index, 0, 30)).toEqual([]);
  expect(upcomingAt(index, 0, 130)).toEqual([
    { vehicle: 0, madeAt: 120, predictedAt: 220, earliestAt: 180, latestAt: 270 },
    { vehicle: 1, madeAt: 120, predictedAt: 520, earliestAt: 420, latestAt: 640 },
  ]);
});

test("moves a bus from expected to arrived only when the clock passes its observed arrival", () => {
  expect(upcomingAt(index, 0, 249).map((u) => u.vehicle)).toEqual([1]);
  expect(arrivedAt(index, 0, 249)).toEqual([]);
  // tick 120 is still the latest at 170: V0 is expected until 250, then it has arrived
  expect(upcomingAt(index, 0, 170).map((u) => u.vehicle)).toEqual([0, 1]);
  const arrived = arrivedAt(index, 0, 250);
  expect(arrived).toHaveLength(1);
  expect(arrived[0].vehicle).toBe(0);
  expect(arrived[0].observedAt).toBe(250);
  expect(arrived[0].predictions.map((p) => [p.madeAt, p.error])).toEqual([
    [60, 10],
    [120, -30],
  ]);
  expect(arrived[0].hits).toBe(2);
});

test("scores only predictions whose answer was already observed", () => {
  expect(scoreAt(index, 249)).toEqual({ hits: 0, total: 0 });
  expect(scoreAt(index, 250)).toEqual({ hits: 2, total: 2 });
  expect(scoreAt(index, 799)).toEqual({ hits: 2, total: 2 });
  // V1's three predictions all missed by more than 2 minutes
  expect(scoreAt(index, 800)).toEqual({ hits: 2, total: 5 });
  expect(scoreAt(index, 800, 0)).toEqual({ hits: 2, total: 5 });
  expect(scoreAt(index, 5400, 1)).toEqual({ hits: 0, total: 0 });
});

test("leaves out a prediction answered more than 20 minutes later", () => {
  expect(index.scored.some((s) => s.stop === 1)).toBe(false);
  expect(arrivedAt(index, 1, 1500)).toEqual([
    { vehicle: 0, observedAt: 1500, predictions: [], hits: 0 },
  ]);
});

test("counts a miss of exactly 2 minutes as right and one second more as wrong", () => {
  const edge = indexReplay({
    ...doc,
    ticks: [[60, [0, 0, 310, 0, 0, 1, 0, 861, 0, 0]]],
    chegadas: [
      [0, 0, 250],
      [1, 0, 800],
    ],
  });
  expect(scoreAt(edge, 5400)).toEqual({ hits: 1, total: 2 });
});

test("formats the simulated clock in Rio time, minutes left and errors", () => {
  expect(formatClock(doc, 0)).toBe("10:00");
  expect(formatClock(doc, 1275, true)).toBe("10:21:15");
  expect(minutesUntil(520, 130)).toBe(7);
  expect(minutesUntil(100, 130)).toBe(0);
  expect(formatDuration(-45)).toBe("45 s");
  expect(formatDuration(130)).toBe("2 min 10 s");
  expect(formatDuration(120)).toBe("2 min");
  expect(percent({ hits: 2, total: 5 })).toBe(40);
  expect(percent({ hits: 0, total: 0 })).toBeNull();
});
