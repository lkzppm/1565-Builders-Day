import { describe, expect, it } from "vitest";
import {
  angleBetween,
  headingOf,
  lengthOf,
  M_PER_DEG_LAT,
  measure,
  project,
  resample,
  slice,
  toX,
  toY,
} from "./path";

// About 1 km east, then 1 km north.
const east = 1000 / (M_PER_DEG_LAT * Math.cos((22.9 * Math.PI) / 180));
const north = 1000 / M_PER_DEG_LAT;
const L = measure([
  [-43.2, -22.9],
  [-43.2 + east, -22.9],
  [-43.2 + east, -22.9 + north],
]);

describe("path geometry", () => {
  it("measures meters along", () => {
    expect(lengthOf(L)).toBeCloseTo(2000, 0);
  });

  it("projects a point: distance to the path and distance along it", () => {
    const hit = project(L, toX(-43.2 + east / 2), toY(-22.9) + 30);
    expect(hit?.dist).toBeCloseTo(30, 3);
    expect(hit?.along).toBeCloseTo(500, 0);
  });

  it("can rule segments out", () => {
    const hit = project(L, toX(-43.2 + east / 2), toY(-22.9) + 30, (i) => i === 1);
    expect(hit?.segment).toBe(1);
    expect(hit?.along).toBeCloseTo(1030, 0);
  });

  it("gives compass headings and the angle between them", () => {
    expect(headingOf(L, 0)).toBeCloseTo(90, 3);
    expect(headingOf(L, 1)).toBeCloseTo(0, 3);
    expect(angleBetween(350, 10)).toBe(20);
    expect(angleBetween(90, 270)).toBe(180);
  });

  it("resamples evenly and slices in travel order", () => {
    const samples = resample(L, 100);
    expect(samples.along.length).toBe(21);
    expect(samples.along[20]).toBeCloseTo(2000, 0);
    const part = slice(L, 500, 1500);
    expect(part).toHaveLength(3);
    expect(part[1]).toEqual([-43.2 + east, -22.9]);
  });
});
