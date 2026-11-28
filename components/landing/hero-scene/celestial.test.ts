import { describe, expect, it } from "vitest";
import { bodies, idle, SINK, SWAP_SECONDS, stepNight } from "./celestial";

describe("stepNight", () => {
  it("reaches the target in SWAP_SECONDS and stops there", () => {
    let night = 0;
    let t = 0;
    const dt = 1 / 60;
    while (night < 1) {
      night = stepNight(night, 1, dt);
      t += dt;
    }
    expect(night).toBe(1);
    expect(t).toBeCloseTo(SWAP_SECONDS, 1);
    expect(stepNight(1, 1, dt)).toBe(1);
  });

  it("turns back mid-swap", () => {
    const half = stepNight(0, 1, SWAP_SECONDS / 2);
    expect(half).toBeCloseTo(0.5);
    expect(stepNight(half, 0, SWAP_SECONDS / 4)).toBeCloseTo(0.25);
  });
});

describe("bodies", () => {
  it("shows the sun by day and the moon by night, fully up", () => {
    const day = bodies(0);
    expect(day.sun).toEqual({ up: 1, drop: 0, opacity: 1 });
    expect(day.moon.opacity).toBe(0);
    expect(day.moon.drop).toBe(SINK);
    const night = bodies(1);
    expect(night.moon).toEqual({ up: 1, drop: 0, opacity: 1 });
    expect(night.sun.opacity).toBe(0);
  });

  it("sets the sun before the moon rises, never both up", () => {
    for (let n = 0; n <= 1; n += 0.01) {
      const { sun, moon } = bodies(n);
      expect(sun.up + moon.up).toBeLessThanOrEqual(1.0001);
      expect(sun.drop).toBeGreaterThanOrEqual(0);
      expect(moon.drop).toBeLessThanOrEqual(SINK);
    }
  });

  it("moves without jumps", () => {
    let last = bodies(0);
    for (let n = 0.01; n <= 1; n += 0.01) {
      const next = bodies(n);
      expect(Math.abs(next.sun.drop - last.sun.drop)).toBeLessThan(0.2);
      expect(Math.abs(next.moon.drop - last.moon.drop)).toBeLessThan(0.2);
      last = next;
    }
  });
});

describe("idle", () => {
  it("rests at time 0 for the still frame", () => {
    expect(idle(0)).toEqual({ float: 0, spin: 0, pulse: 1 });
  });
});
