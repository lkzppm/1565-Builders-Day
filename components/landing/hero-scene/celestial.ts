// Day and night in the diorama's sky: the sun by day (light theme), the moon by night (dark theme).
// Pure functions of a single "night" value in 0..1 and the clock, so the scene can jump to either
// end at once (reduced motion, off screen) and the theme flip is a short eased swap: the sun sets,
// then the moon rises in its place.

/** Seconds a full day-to-night (or night-to-day) swap takes. */
export const SWAP_SECONDS = 0.8;
/** How far a body sinks below its place while setting, in scene units. */
export const SINK = 5;

const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
/** Smoothstep: eased in and out, flat at both ends. */
const smooth = (k: number) => {
  const c = clamp01(k);
  return c * c * (3 - 2 * c);
};

/** Moves `night` toward `target` (0 or 1) at a constant rate, one swap per SWAP_SECONDS. */
export function stepNight(night: number, target: number, dt: number, seconds = SWAP_SECONDS) {
  const room = target - night;
  const reach = dt / seconds;
  return Math.abs(room) <= reach ? target : night + Math.sign(room) * reach;
}

export type Body = {
  /** 0 when set (below its place and gone), 1 when up. */
  up: number;
  /** Offset below its place, scene units. */
  drop: number;
  opacity: number;
};

const body = (up: number): Body => ({
  up,
  drop: (1 - up) * SINK,
  opacity: smooth(up / 0.7),
});

/**
 * Where the sun and the moon are at a given `night`. The sun sets over the first 60% of the swap
 * and the moon rises over the last 60%, so for a moment both are low in the sky, never both up.
 */
export function bodies(night: number) {
  const n = clamp01(night);
  return {
    sun: body(1 - smooth(n / 0.6)),
    moon: body(smooth((n - 0.4) / 0.6)),
  };
}

/** Idle life, still at time 0 under reduced motion: a slow float, turning rays, a soft pulse. */
export function idle(time: number) {
  return {
    float: 0.12 * Math.sin(time * 0.45),
    spin: time * 0.04,
    pulse: 1 + 0.045 * Math.sin(time * 0.8),
  };
}

/** Twinkle of one star group in 0.55..1, out of phase by `phase`. */
export function twinkle(time: number, phase: number) {
  return 0.775 + 0.225 * Math.sin(time * 1.3 + phase);
}
