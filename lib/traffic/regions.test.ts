import { describe, expect, it } from "vitest";
import { REGIONS, regionOf } from "@/lib/swarm/build-swarm";
import { CITY_OUTLINE, type LngLat, REGION_BORDERS, REGION_SHAPES } from "./regions";

const area = (ring: LngLat[]) => {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  }
  return Math.abs(sum / 2);
};

const inside = ([x, y]: LngLat, ring: LngLat[]) => {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) result = !result;
  }
  return result;
};

const distanceToRing = ([x, y]: LngLat, ring: LngLat[]) => {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j];
    const [bx, by] = ring[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
};

/** The sampled point of a ring farthest from its edges: well inside, never on a cut. */
const deepPoint = (ring: LngLat[]): LngLat => {
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const [west, east, south, north] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ];
  let best: LngLat = ring[0];
  let bestDistance = -1;
  for (let i = 1; i < 40; i++) {
    for (let j = 1; j < 40; j++) {
      const point: LngLat = [west + ((east - west) * i) / 40, south + ((north - south) * j) / 40];
      if (!inside(point, ring)) continue;
      const distance = distanceToRing(point, ring);
      if (distance > bestDistance) [best, bestDistance] = [point, distance];
    }
  }
  return best;
};

describe("operational regions", () => {
  it("has all five regions, in the agents' order", () => {
    expect(REGION_SHAPES.map((region) => region.id)).toEqual(REGIONS.map((region) => region.id));
    for (const region of REGION_SHAPES) expect(region.pieces.length).toBeGreaterThan(0);
  });

  it("draws the same split the agents use", () => {
    for (const region of REGION_SHAPES) {
      const largest = [...region.pieces].sort((a, b) => area(b) - area(a))[0];
      const [lng, lat] = deepPoint(largest);
      expect(regionOf(lat, lng)).toBe(region.id);
      // Every piece, not only the largest, belongs to its region.
      for (const piece of region.pieces) {
        const [x, y] = deepPoint(piece);
        expect(regionOf(y, x)).toBe(region.id);
      }
    }
  });

  it("has dividing lines inside the outline's bounding box", () => {
    expect(REGION_BORDERS.length).toBeGreaterThan(0);
    const points = CITY_OUTLINE.flat();
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    for (const line of REGION_BORDERS) {
      expect(line.length).toBeGreaterThanOrEqual(2);
      for (const [x, y] of line) {
        expect(x).toBeGreaterThanOrEqual(Math.min(...xs));
        expect(x).toBeLessThanOrEqual(Math.max(...xs));
        expect(y).toBeGreaterThanOrEqual(Math.min(...ys));
        expect(y).toBeLessThanOrEqual(Math.max(...ys));
      }
    }
  });
});
