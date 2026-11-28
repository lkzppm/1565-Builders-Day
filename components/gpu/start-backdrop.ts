import { effect, frame, init, type ShaderSource, surface } from "vgpu";
import type { BackdropCamera, CameraFeed } from "./camera-feed";
import { type BackdropColors, type Rgba, readBackdropColors } from "./read-colors";
import aurora from "./shaders/aurora.wgsl";
import cells from "./shaders/cells.wgsl";
import city from "./shaders/city.wgsl";
import halftone from "./shaders/halftone.wgsl";

/** The general-purpose backdrops (the /kit gallery lists these). */
export const BACKDROPS = ["halftone", "cells", "aurora"] as const;
export type BackdropVariant = (typeof BACKDROPS)[number];
/** Every shader, including "city": the landing hero's, which continues a 3D scene (camera feed). */
export type ShaderVariant = BackdropVariant | "city";

const SHADERS: Record<ShaderVariant, ShaderSource> = { halftone, cells, aurora, city };
// CSS pixels between grid cells (aurora and city have no grid, but share the uniform shape).
const PITCH: Record<ShaderVariant, number> = { halftone: 16, cells: 26, aurora: 1, city: 1 };
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// Where the clock starts, so the first frame already has waves in it.
const START = 14;
const SWAP_MS = 180;
// Springs as (angular frequency, damping ratio): the swell lags the pointer and wobbles a little,
// and pops in with a bounce.
const FOLLOW = [11, 0.55] as const;
const PRESS = [14, 0.35] as const;

type Spring = { x: number; v: number };
function step(s: Spring, target: number, [w, z]: readonly [number, number], dt: number) {
  s.v += (w * w * (target - s.x) - 2 * z * w * s.v) * dt;
  s.x += s.v * dt;
}

const skyOf = ({ sky }: BackdropCamera) =>
  sky ? [...sky.at, Math.max(0, Math.min(1, sky.strength))] : [0, 0, 0, 0];
const haloOf = ({ sky }: BackdropCamera) => (sky ? [...sky.color, 0] : [0, 0, 0, 0]);

function ease(from: Rgba, to: Rgba, k: number) {
  for (let i = 0; i < 4; i++) from[i] += (to[i] - from[i]) * k;
}

export type BackdropOptions = {
  variant: ShaderVariant;
  // One resting frame: no animation, no pointer response (prefers-reduced-motion).
  still: boolean;
  interactive: boolean;
  onFirstFrame: () => void;
  onFailure: (error: unknown) => void;
  /** The camera of a scene drawn over the backdrop, for shaders that continue it (city). */
  camera?: CameraFeed;
};

export type BackdropHandle = {
  setVariant: (variant: ShaderVariant) => void;
  /** Back on screen after its route was hidden: draw a frame (the loop resumes when visible). */
  show: () => void;
  /** Idempotent. */
  dispose: () => void;
};

// Draws the backdrop on `canvas`; `host` is the element that receives the pointer and whose
// tokens the colors come from. Pauses off screen and in hidden tabs, follows theme and --hue
// changes, and reports failure (no adapter, a lost device) so the caller can fall back.
export function startBackdrop(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  options: BackdropOptions,
): BackdropHandle {
  let disposed = false;
  let variant = options.variant;
  let live = false;
  let swapTimer = 0;
  let request = () => {};
  const cleanups: (() => void)[] = [];
  const stop = () => {
    if (disposed) return;
    disposed = true;
    window.clearTimeout(swapTimer);
    for (const fn of cleanups.reverse()) fn();
  };

  void (async () => {
    if (!("gpu" in navigator)) throw new Error("WebGPU is not available");
    const gpu = await init();
    if (disposed) {
      gpu.dispose();
      return;
    }
    cleanups.push(() => gpu.dispose());

    const target = surface(gpu, canvas, {
      dpr: [1, 1.5],
      alphaMode: "premultiplied",
      clearColor: [0, 0, 0, 0],
    });
    cleanups.push(() => target.dispose());

    let wanted: BackdropColors = readBackdropColors(host);
    const shown = {
      accent: [...wanted.accent] as Rgba,
      accent2: [...wanted.accent2] as Rgba,
      paper: [...wanted.paper] as Rgba,
      ink: [...wanted.ink] as Rgba,
    };
    // The camera-bound layer fades in when the scene's camera arrives and out when it goes.
    const feed = options.camera;
    let lens: BackdropCamera = {
      inverse: IDENTITY,
      eye: [0, 0, 0],
      ahead: [0, 0, -1],
      fog: [1, 2],
    };
    let seen = 0;
    let size: [number, number] = [target.size[0], target.size[1]];
    let dpr = target.dpr;

    const effects = new Map<ShaderVariant, ReturnType<typeof effect>>();
    const effectFor = (v: ShaderVariant) => {
      let fx = effects.get(v);
      if (!fx) {
        fx = effect(gpu, SHADERS[v], {
          label: `backdrop-${v}`,
          set: {
            params: {
              size,
              pointer: [-1e4, -1e4],
              time: START,
              press: 0,
              pitch: PITCH[v] * dpr,
              dark: wanted.dark ? 1 : 0,
              accent: shown.accent,
              paper: shown.paper,
              ink: shown.ink,
              accent2: shown.accent2,
              view: Array.from(lens.inverse),
              eye: [...lens.eye, seen],
              ahead: [...lens.ahead, 0],
              fog: [...lens.fog, 0, 0],
              sky: skyOf(lens),
              halo: haloOf(lens),
            },
          },
        });
        effects.set(v, fx);
      }
      return fx;
    };
    cleanups.push(() => {
      for (const fx of effects.values()) fx.dispose();
    });
    cleanups.push(
      target.onResize(({ width, height, dpr: ratio }) => {
        size = [width, height];
        dpr = ratio;
        for (const [v, fx] of effects) fx.set({ params: { size, pitch: PITCH[v] * ratio } });
        request();
      }),
    );

    let time = START;
    const follow = { x: { x: -1e4, v: 0 }, y: { x: -1e4, v: 0 } };
    let aim: [number, number] = [-1e4, -1e4];
    const press: Spring = { x: 0, v: 0 };
    let pressTarget = 0;
    let colorsDirty = false;

    let visible = false;
    let raf = 0;
    let last = 0;
    let first = true;
    const animating = () => !options.still && visible && !document.hidden;

    const tick = (now: number) => {
      raf = 0;
      if (disposed) return;
      const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 0;
      last = now;
      if (colorsDirty) {
        colorsDirty = false;
        wanted = readBackdropColors(host);
      }
      // Theme and hue changes ease in over a few frames instead of popping.
      const k = animating() ? 1 - Math.exp(-dt * 10) : 1;
      ease(shown.accent, wanted.accent, k);
      ease(shown.paper, wanted.paper, k);
      ease(shown.ink, wanted.ink, k);
      ease(shown.accent2, wanted.accent2, k);
      const camera = feed?.read() ?? null;
      if (camera) lens = camera;
      // Over ~0.6 s while animating; at once for a still frame.
      seen += ((camera ? 1 : 0) - seen) * (animating() ? 1 - Math.exp(-dt * 5) : 1);
      if (Math.abs(seen - (camera ? 1 : 0)) < 0.002) seen = camera ? 1 : 0;
      if (animating()) {
        time += dt;
        step(follow.x, aim[0], FOLLOW, dt);
        step(follow.y, aim[1], FOLLOW, dt);
        step(press, pressTarget, PRESS, dt);
      }
      const fx = effectFor(variant);
      fx.set({
        params: {
          time,
          pointer: [follow.x.x, follow.y.x],
          press: Math.max(press.x, 0),
          dark: wanted.dark ? 1 : 0,
          accent: shown.accent,
          paper: shown.paper,
          ink: shown.ink,
          accent2: shown.accent2,
          view: Array.from(lens.inverse),
          eye: [...lens.eye, seen],
          ahead: [...lens.ahead, 0],
          fog: [...lens.fog, 0, 0],
          sky: skyOf(lens),
          halo: haloOf(lens),
        },
      });
      frame(gpu, (f) => f.pass(target, fx));
      if (first) {
        first = false;
        live = true;
        options.onFirstFrame();
      }
      if (animating()) raf = requestAnimationFrame(tick);
    };

    request = () => {
      if (!raf && !disposed) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    cleanups.push(() => cancelAnimationFrame(raf));

    const io = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      if (visible) request();
    });
    io.observe(host);
    cleanups.push(() => io.disconnect());

    const onVisibility = () => {
      if (!document.hidden) request();
    };
    document.addEventListener("visibilitychange", onVisibility);
    cleanups.push(() => document.removeEventListener("visibilitychange", onVisibility));

    const recolor = () => {
      colorsDirty = true;
      request();
    };
    if (feed) cleanups.push(feed.subscribe(() => request()));

    const themeObserver = new MutationObserver(recolor);
    themeObserver.observe(document.documentElement, { attributeFilter: ["data-theme", "style"] });
    cleanups.push(() => themeObserver.disconnect());
    const scheme = matchMedia("(prefers-color-scheme: light)");
    scheme.addEventListener("change", recolor);
    cleanups.push(() => scheme.removeEventListener("change", recolor));

    if (
      options.interactive &&
      !options.still &&
      matchMedia("(hover: hover) and (pointer: fine)").matches
    ) {
      const move = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        const k = size[0] / Math.max(canvas.clientWidth, 1);
        aim = [(event.clientX - rect.left) * k, (event.clientY - rect.top) * k];
        // Entering: the swell starts where the pointer is instead of flying in from afar.
        if (pressTarget === 0 && press.x < 0.05) {
          follow.x = { x: aim[0], v: 0 };
          follow.y = { x: aim[1], v: 0 };
        }
        pressTarget = 1;
        request();
      };
      const leave = () => {
        pressTarget = 0;
      };
      host.addEventListener("pointermove", move);
      host.addEventListener("pointerleave", leave);
      cleanups.push(() => {
        host.removeEventListener("pointermove", move);
        host.removeEventListener("pointerleave", leave);
      });
    }

    void gpu.lost.then(() => {
      if (disposed) return;
      stop();
      options.onFailure(new Error("The GPU device was lost"));
    });

    request();
  })().catch((error: unknown) => {
    if (disposed) return;
    stop();
    options.onFailure(error);
  });

  return {
    setVariant(next) {
      if (next === variant) return;
      window.clearTimeout(swapTimer);
      if (!live || options.still) {
        variant = next;
        request();
        return;
      }
      // Dip out, swap the shader, fade back in (styles/site.css, .backdrop-canvas[data-swapping]).
      canvas.dataset.swapping = "";
      swapTimer = window.setTimeout(() => {
        variant = next;
        delete canvas.dataset.swapping;
        request();
      }, SWAP_MS);
    },
    show: () => request(),
    dispose: stop,
  };
}
