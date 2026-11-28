import { describe, expect, test } from "vitest";
import { metroLine, metroTrains } from "./metro";
import type { TrafficSnapshot, Vehicle } from "./types";
import {
  bandWord,
  freshnessText,
  lineSummary,
  lineTitle,
  pushSample,
  sparkPoints,
  trainEstimate,
} from "./vehicle-info";

const bus = (id: string, line: string | null, speedKmh: number, mode: Vehicle["mode"] = "onibus") =>
  ({
    id,
    mode,
    routeId: null,
    line,
    lineName: "Jacaré - Copacabana",
    direction: null,
    lng: -43.18,
    lat: -22.97,
    speedKmh,
    bearing: null,
    timestamp: 1_000,
  }) satisfies Vehicle;

const snapshot = (vehicles: Vehicle[]): TrafficSnapshot => ({
  source: "smtr-gtfs-rt",
  fetchedAt: 1_000,
  vehicles,
  cells: [],
});

test("the band in one word, standing still apart", () => {
  expect(bandWord(0)).toBe("parado");
  expect(bandWord(6)).toBe("lento");
  expect(bandWord(17)).toBe("moderado");
  expect(bandWord(40)).toBe("fluindo");
});

test("freshness in seconds, then minutes", () => {
  expect(freshnessText(1_000, 1_018)).toBe("GPS há 18 s");
  expect(freshnessText(1_000, 1_000 + 185)).toBe("GPS há 3 min");
  expect(freshnessText(1_000, 990)).toBe("GPS há 0 s");
});

test("the line summary counts only the same line and mode", () => {
  const a = bus("A", "474", 10);
  const summary = lineSummary(
    snapshot([a, bus("B", "474", 20), bus("C", "474", 30, "brt"), bus("D", "472", 5)]),
    a,
  );
  expect(summary).toEqual({ count: 2, avgKmh: 15 });
  expect(lineSummary(snapshot([a]), bus("E", null, 3))).toBeNull();
});

test("metro titles are spelled out", () => {
  const train = metroTrains(Date.UTC(2026, 10, 25, 15))[0];
  const { title, terminals } = lineTitle(train);
  expect(title).toMatch(/^Linha \d$/);
  expect(terminals).toContain("–");
  expect(lineTitle(bus("A", "474", 10)).title).toBe("474");
});

describe("speed history", () => {
  test("the same fix is not added twice and only the last 20 stay", () => {
    let history = pushSample([], { t: 1, kmh: 10 });
    expect(pushSample(history, { t: 1, kmh: 12 })).toBe(history);
    for (let t = 2; t <= 30; t++) history = pushSample(history, { t, kmh: t });
    expect(history).toHaveLength(20);
    expect(history[0].t).toBe(11);
  });

  test("sparkline points span the box, zero at the bottom", () => {
    expect(
      sparkPoints(
        [
          { t: 1, kmh: 0 },
          { t: 2, kmh: 20 },
        ],
        100,
        20,
      ),
    ).toBe("0.0,20.0 100.0,0.0");
    expect(sparkPoints([], 100, 20)).toBe("");
  });
});

function trainAt(timeMs: number, id: string): Vehicle {
  const found = metroTrains(timeMs).find((train) => train.id === id);
  if (!found) throw new Error(`no train ${id} at ${timeMs}`);
  return found;
}

describe("train estimate", () => {
  // Wednesday 2026-11-25, 05:00 in Rio (UTC-3): the first trips leave their terminals.
  const open = Date.UTC(2026, 10, 25, 8);
  const l1 = metroLine("L1") as NonNullable<ReturnType<typeof metroLine>>;
  const first = l1.stations[0];
  const second = l1.stations[1];
  const last = l1.stations[l1.stations.length - 1];

  test("a train leaving its terminal heads to the other end, next station the second", () => {
    const train = trainAt(open, "L1-I0");
    expect(trainEstimate(train)).toEqual({
      heading: last.name,
      station: second.name,
      atStation: false,
    });
    const back = trainAt(open, "L1-V0");
    expect(trainEstimate(back)?.heading).toBe(first.name);
  });

  test("a train standing at a station says so", () => {
    const run = (second.at - first.at) / (l1.runKmh / 3.6);
    const train = trainAt(open + (Math.ceil(run) + 5) * 1000, "L1-I0");
    expect(trainEstimate(train)).toEqual({
      heading: last.name,
      station: second.name,
      atStation: true,
    });
  });

  test("not a train: no estimate", () => {
    expect(trainEstimate(bus("B31045", "474", 10))).toBeNull();
  });
});
