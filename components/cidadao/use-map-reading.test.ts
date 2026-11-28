import { expect, test } from "vitest";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { breaksTimeline } from "./use-map-reading";

const reading = (source: TrafficSnapshot["source"], at?: number): TrafficSnapshot => ({
  source,
  fetchedAt: 1000,
  vehicles: [],
  cells: [],
  simulated: at === undefined ? undefined : { at, label: "sábado, 21/11/2026" },
});

test("a replay frame continues the one before it, until the loop goes back to the start", () => {
  expect(breaksTimeline(reading("replay-smtr", 100), reading("replay-smtr", 120))).toBe(false);
  expect(breaksTimeline(reading("replay-smtr", 1880), reading("replay-smtr", 100))).toBe(true);
});

test("live readings continue each other; switching source does not", () => {
  expect(breaksTimeline(reading("smtr-gtfs-rt"), reading("smtr-gtfs-rt"))).toBe(false);
  expect(breaksTimeline(reading("smtr-gtfs-rt"), reading("replay-smtr", 100))).toBe(true);
  expect(breaksTimeline(reading("replay-smtr", 100), reading("smtr-gtfs-rt"))).toBe(true);
});
