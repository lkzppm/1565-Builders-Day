// Where each vehicle is at a given time. Pure functions of the clock, so the scene can jump to any
// moment (the reduced-motion still frame) and pausing just stops the clock.

const mod = (t: number, m: number) => ((t % m) + m) % m;

export type Cruise = {
  /** Center x where the vehicle starts, off the diorama. */
  from: number;
  /** Center x where it leaves the diorama. */
  to: number;
  /** Units per second. */
  speed: number;
  /** Seconds spent off the diorama before the next pass. */
  rest: number;
};

/** Constant speed from `from` to `to`, then a rest off screen, on repeat. */
export function cruise(path: Cruise) {
  const distance = Math.abs(path.to - path.from);
  const dir = Math.sign(path.to - path.from);
  const travel = distance / path.speed;
  const cycle = travel + path.rest;
  return {
    cycle,
    /** Seconds into the cycle at which the center passes `x`. */
    timeAt: (x: number) => Math.abs(x - path.from) / path.speed,
    at(time: number) {
      const t = Math.min(mod(time, cycle), travel);
      return path.from + dir * path.speed * t;
    },
  };
}

export type StopAndGo = Cruise & {
  /** Center x where the vehicle stops. */
  stop: number;
  /** Distance over which it brakes (and later pulls away). */
  brake: number;
  /** Seconds standing at the stop, doors included. */
  dwell: number;
};

/** Seconds the doors take to open, and again to close. */
export const DOOR_SECONDS = 0.7;

const smooth = (k: number) => k * k * (3 - 2 * k);

/**
 * Cruise, brake into the stop, dwell with the doors open, pull away, cruise out. Speed follows a
 * half cosine while braking and pulling away, so velocity is continuous and acceleration starts
 * and ends at zero: no jerk at either end.
 */
export function stopAndGo(path: StopAndGo) {
  const dir = Math.sign(path.to - path.from);
  const { speed: v, brake, dwell } = path;
  const approach = Math.abs(path.stop - path.from) - brake;
  const leave = Math.abs(path.to - path.stop) - brake;
  const tb = (2 * brake) / v;
  const t1 = approach / v;
  const t2 = t1 + tb;
  const t3 = t2 + dwell;
  const t4 = t3 + tb;
  const t5 = t4 + leave / v;
  const cycle = t5 + path.rest;
  const w = Math.PI / tb;
  return {
    cycle,
    /** Seconds into the cycle at the middle of the dwell. */
    dwellMiddle: t2 + dwell / 2,
    at(time: number) {
      const t = mod(time, cycle);
      let s: number;
      let doors = 0;
      if (t < t1) s = v * t;
      else if (t < t2) {
        const tau = t - t1;
        s = approach + (v / 2) * (tau + Math.sin(w * tau) / w);
      } else if (t < t3) {
        s = approach + brake;
        doors = smooth(Math.min(1, (t - t2) / DOOR_SECONDS, (t3 - t) / DOOR_SECONDS));
      } else if (t < t4) {
        const tau = t - t3;
        s = approach + brake + (v / 2) * (tau - Math.sin(w * tau) / w);
      } else if (t < t5) s = approach + 2 * brake + v * (t - t4);
      else s = approach + 2 * brake + leave;
      return { x: path.from + dir * s, doors };
    },
  };
}
