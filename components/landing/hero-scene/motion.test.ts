import { describe, expect, it } from "vitest";
import { cruise, stopAndGo } from "./motion";

const brt = stopAndGo({ from: -20, to: 20, stop: 0, speed: 4, brake: 6, dwell: 3, rest: 2 });

describe("stopAndGo", () => {
  it("starts at from, stands at stop with the doors open, ends at to", () => {
    expect(brt.at(0).x).toBeCloseTo(-20);
    const middle = brt.at(brt.dwellMiddle);
    expect(middle.x).toBeCloseTo(0);
    expect(middle.doors).toBe(1);
    expect(brt.at(brt.cycle - 0.01).x).toBeCloseTo(20);
  });

  it("moves forward only, with no jump in speed", () => {
    let last = brt.at(0).x;
    let lastSpeed = 4;
    const dt = 0.01;
    for (let t = dt; t < brt.cycle - 2; t += dt) {
      const x = brt.at(t).x;
      const speed = (x - last) / dt;
      expect(speed).toBeGreaterThanOrEqual(-1e-6);
      expect(Math.abs(speed - lastSpeed)).toBeLessThan(0.1);
      last = x;
      lastSpeed = speed;
    }
  });

  it("repeats every cycle", () => {
    expect(brt.at(3.3 + brt.cycle).x).toBeCloseTo(brt.at(3.3).x);
  });
});

describe("cruise", () => {
  it("runs from one end to the other and rests there", () => {
    const bus = cruise({ from: 20, to: -20, speed: 5, rest: 2 });
    expect(bus.at(0)).toBeCloseTo(20);
    expect(bus.at(4)).toBeCloseTo(0);
    expect(bus.at(9)).toBeCloseTo(-20);
    expect(bus.timeAt(0)).toBeCloseTo(4);
  });
});
