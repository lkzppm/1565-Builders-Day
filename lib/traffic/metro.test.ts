import { expect, test } from "vitest";
import { DWELL_SECONDS, forEachTrain, METRO_LINES, metroTrains, tripProgress } from "./metro";

// Saturday 2026-11-28 12:00 in Rio (UTC-3).
const NOON = Date.UTC(2026, 10, 28, 15, 0, 0);

test("the lines are built from the OSM track", () => {
  expect(METRO_LINES.map((line) => line.id)).toEqual(["L1", "L2", "L4"]);
  for (const line of METRO_LINES) {
    expect(line.stations.length).toBeGreaterThan(5);
    expect(line.tripSeconds).toBeGreaterThan(10 * 60);
    expect(line.tripSeconds).toBeLessThan(80 * 60);
    // Stations in order along the track.
    const at = line.stations.map((station) => station.at);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  }
});

test("at noon every line runs trains both ways, about one per headway", () => {
  const trains = metroTrains(NOON);
  for (const line of METRO_LINES) {
    for (const direction of [0, 1]) {
      const count = trains.filter((t) => t.line === line.id && t.direction === direction).length;
      const expected = line.tripSeconds / line.headwaySeconds;
      expect(Math.abs(count - expected)).toBeLessThanOrEqual(1);
    }
  }
  expect(trains.every((t) => t.mode === "metro" && t.estimated === true)).toBe(true);
  expect(new Set(trains.map((t) => t.id)).size).toBe(trains.length);
});

test("a pure function of time", () => {
  expect(metroTrains(NOON)).toEqual(metroTrains(NOON));
});

test("no trains at 3 am, and Sunday opens at 7", () => {
  expect(metroTrains(Date.UTC(2026, 10, 28, 6, 0, 0))).toHaveLength(0);
  // Sunday 2026-11-29 06:30 local.
  expect(metroTrains(Date.UTC(2026, 10, 29, 9, 30, 0))).toHaveLength(0);
  expect(metroTrains(Date.UTC(2026, 10, 29, 10, 30, 0)).length).toBeGreaterThan(0);
});

test("trips that left before midnight still run after it", () => {
  // Sunday 00:10 local: Saturday's last trips are on their way.
  expect(metroTrains(Date.UTC(2026, 10, 29, 3, 10, 0)).length).toBeGreaterThan(0);
});

test("a train keeps its id and only moves forward", () => {
  const before = new Map(metroTrains(NOON).map((t) => [t.id, t]));
  const after = metroTrains(NOON + 20_000);
  let moved = 0;
  for (const train of after) {
    const earlier = before.get(train.id);
    if (!earlier) continue;
    const distance = Math.hypot(train.lng - earlier.lng, train.lat - earlier.lat);
    expect(distance).toBeLessThan(0.01); // well under 1 km in 20 s
    if (distance > 0) moved += 1;
  }
  expect(moved).toBeGreaterThan(10);
});

test("a train stops at each station for the dwell time", () => {
  const line = METRO_LINES[0];
  const speed = line.runKmh / 3.6;
  const firstGap = line.stations[1].at - line.stations[0].at;
  const arrival = firstGap / speed;
  expect(tripProgress(line, 0, arrival + DWELL_SECONDS / 2)).toEqual({ meters: firstGap, kmh: 0 });
  expect(tripProgress(line, 0, arrival / 2).meters).toBeCloseTo(firstGap / 2, 0);
  // Back the other way it leaves from the last station.
  const stops = line.stations;
  const backGap = stops[stops.length - 1].at - stops[stops.length - 2].at;
  expect(tripProgress(line, 1, backGap / speed + 1).meters).toBeCloseTo(backGap, 0);
});

test("forEachTrain visits the same trains metroTrains returns", () => {
  let count = 0;
  forEachTrain(NOON, () => {
    count += 1;
  });
  expect(count).toBe(metroTrains(NOON).length);
});
