import { expect, test } from "vitest";
import { REPLAY_FRAME_SECONDS, replayLabel, replaySeq, replayVehicles } from "./replay";

const NOW = 1_795_870_000;

test("frame tuples become vehicles; malformed ones are skipped", () => {
  const vehicles = replayVehicles(
    [
      ["B1", "636", -43.23, -22.92, 18.5, 90, 12],
      ["B2", "", -43.2, -22.9, 0, null, 0],
      ["B3", "636", null, -22.9, 10, 0, 5],
      [null, "636", -43.2, -22.9, 10, 0, 5],
      [42, "999999", -43.21, -22.91, Number.NaN, 180],
    ],
    NOW,
  );
  expect(vehicles.map((vehicle) => vehicle.id)).toEqual(["B1", "B2", "42"]);
  expect(vehicles[0]).toEqual({
    id: "B1",
    mode: "onibus",
    routeId: null,
    line: "636",
    lineName: "Merck - Saens Peña",
    direction: null,
    lng: -43.23,
    lat: -22.92,
    speedKmh: 18.5,
    speedFrom: "track",
    bearing: 90,
    timestamp: NOW - 12,
  });
  expect(vehicles[1]).toMatchObject({ line: null, lineName: null, bearing: null, timestamp: NOW });
  // An unknown line keeps its number; a missing speed or age falls back to 0.
  expect(vehicles[2]).toMatchObject({
    line: "999999",
    lineName: null,
    speedKmh: 0,
    timestamp: NOW,
  });
});

test("the label names the recorded day in Rio's time zone", () => {
  expect(replayLabel(Date.UTC(2026, 10, 21, 13, 40) / 1000)).toBe("sábado, 21/11/2026");
  // 23:30 in Rio is already the next day in UTC.
  expect(replayLabel(Date.UTC(2026, 10, 22, 2, 30) / 1000)).toBe("sábado, 21/11/2026");
});

test("the frame advances every 20 s and loops over the recording", () => {
  const start = 1_000 * REPLAY_FRAME_SECONDS;
  expect(replaySeq(start, 0, 90)).toBe(1_000 % 90);
  expect(replaySeq(start + REPLAY_FRAME_SECONDS - 1, 0, 90)).toBe(1_000 % 90);
  expect(replaySeq(start + REPLAY_FRAME_SECONDS, 0, 90)).toBe(1_001 % 90);
  expect(replaySeq(89 * REPLAY_FRAME_SECONDS, 5, 90)).toBe(94);
  expect(replaySeq(90 * REPLAY_FRAME_SECONDS, 5, 90)).toBe(5);
});
