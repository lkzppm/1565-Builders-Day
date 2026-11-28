import { describe, expect, it } from "vitest";
import stored from "../../public/data/bus-lines.json";
import { decodeBusLines, decodePath } from "./bus-lines";

describe("bus lines", () => {
  it("decodes a path stored as a first point and differences", () => {
    expect(decodePath([-4320000, -2290000, 100, -50, -10, 20])).toEqual([
      [-43.2, -22.9],
      [-43.199, -22.9005],
      [-43.1991, -22.9003],
    ]);
  });

  it("holds every line inside the city, one path per direction", () => {
    const paths = decodeBusLines(stored);
    expect(paths.length).toBeGreaterThan(800);
    for (const { path } of paths) {
      expect(path.length).toBeGreaterThanOrEqual(2);
      for (const [lng, lat] of path) {
        expect(lng).toBeGreaterThan(-44.2);
        expect(lng).toBeLessThan(-42.7);
        expect(lat).toBeGreaterThan(-23.4);
        expect(lat).toBeLessThan(-22.4);
      }
    }
    const line474 = paths.filter((item) => item.line.line === "474");
    expect(line474).toHaveLength(2);
    expect(line474[0].line.name).toContain("Copacabana");
    expect(paths.some((item) => item.line.mode === "brt")).toBe(true);
  });
});
