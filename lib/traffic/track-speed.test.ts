import { expect, test } from "vitest";
import { createSpeedTracker } from "./track-speed";
import type { Vehicle } from "./types";

const T0 = 1_795_870_000;
// 0.001 degree of latitude is about 111 m.
function bus(seconds: number, lat: number, reportedKmh: number, id = "A1"): Vehicle {
  return {
    id,
    mode: "onibus",
    routeId: null,
    line: "474",
    lineName: null,
    direction: 0,
    lng: -43.2,
    lat,
    speedKmh: reportedKmh,
    bearing: null,
    timestamp: T0 + seconds,
  };
}

test("a vehicle seen for the first time keeps the reported speed, marked as such", () => {
  const tracker = createSpeedTracker();
  const [first] = tracker.measure([bus(0, -22.9, 18)], T0);
  expect(first).toMatchObject({ speedKmh: 18, speedFrom: "instant" });
});

test("a bus that reports 0 at a stop but covered ground is measured as moving", () => {
  const tracker = createSpeedTracker();
  tracker.measure([bus(0, -22.9, 30)], T0);
  // 0.005 degree of latitude, about 557 m, in 60 s: about 33 km/h, while the GPS says 0.
  const [now] = tracker.measure([bus(60, -22.895, 0)], T0 + 60);
  expect(now.speedFrom).toBe("track");
  expect(now.speedKmh).toBeGreaterThan(31);
  expect(now.speedKmh).toBeLessThan(35);
});

test("a parked bus reads near zero whatever the GPS reports", () => {
  const tracker = createSpeedTracker();
  tracker.measure([bus(0, -22.9, 12)], T0);
  const [now] = tracker.measure([bus(60, -22.90001, 12)], T0 + 60);
  expect(now).toMatchObject({ speedFrom: "track" });
  expect(now.speedKmh).toBeLessThan(1);
});

test("the same fix read twice does not change the measure", () => {
  const tracker = createSpeedTracker();
  tracker.measure([bus(0, -22.9, 30)], T0);
  const [once] = tracker.measure([bus(60, -22.895, 0)], T0 + 60);
  const [twice] = tracker.measure([bus(60, -22.895, 0)], T0 + 75);
  expect(twice.speedKmh).toBe(once.speedKmh);
});

test("fixes too close in time, and position jumps, fall back to the reported speed", () => {
  const tracker = createSpeedTracker();
  tracker.measure([bus(0, -22.9, 22), bus(0, -22.9, 22, "B2")], T0);
  const [close, jump] = tracker.measure([bus(10, -22.8995, 22), bus(60, -22.8, 22, "B2")], T0 + 60);
  expect(close).toMatchObject({ speedKmh: 22, speedFrom: "instant" });
  // 11 km in a minute is a broken fix, not a bus.
  expect(jump).toMatchObject({ speedKmh: 22, speedFrom: "instant" });
});

test("the baseline never reaches further back than two minutes", () => {
  const tracker = createSpeedTracker();
  tracker.measure([bus(0, -22.9, 30)], T0);
  // Moved for a while, then stood still: the old fix must not keep the speed up.
  tracker.measure([bus(200, -22.88, 0)], T0 + 200);
  const [now] = tracker.measure([bus(260, -22.88, 0)], T0 + 260);
  expect(now).toMatchObject({ speedKmh: 0, speedFrom: "track" });
});
