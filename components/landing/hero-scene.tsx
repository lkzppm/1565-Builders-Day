"use client";

import { useRef, useState } from "react";
import { useRetained } from "@/lib/use-retained";
import { HeroSceneFallback } from "./hero-scene/fallback";
import type { SceneHandle } from "./hero-scene/start-scene";

type State = "pending" | "live" | "fallback";

// Each scene draws on a canvas of its own, made here: a canvas whose context was released hands
// that lost context back to the next renderer, which is what made three.js throw.
const CANVAS_CLASS =
  "absolute inset-0 block h-full w-full opacity-0 transition-opacity duration-300 ease-(--ease-out) group-data-[state=live]/scene:opacity-100 motion-reduce:transition-none";

// The landing hero's 3D diorama: a slice of a Rio street with a BRT and a city bus passing the stop
// and a metro train in the tunnel below, modelled in three.js from primitives (hero-scene/build.ts).
// three.js loads after first paint through a dynamic import; until the first frame, and whenever
// WebGL is missing or lost, a static token-colored drawing shows instead. Decorative: aria-hidden,
// never focusable, no pointer capture. One still frame under prefers-reduced-motion.
// The scene outlives a hidden route (lib/use-retained.ts): coming back to the landing shows the
// same scene at once instead of building a new one.
export function HeroScene({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<State>("pending");

  useRetained(() => heroScene(host.current, setState));

  // The outer box takes the caller's class (often position: absolute; inset: 0) and sets no position
  // of its own, so it never overrides it; the inner box is the containing block for the layers.
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none h-full w-full select-none ${className ?? ""}`}
    >
      <div
        ref={host}
        data-state={state}
        className="group/scene relative h-full w-full overflow-hidden"
      >
        <HeroSceneFallback className="absolute inset-0 h-full w-full transition-opacity duration-300 ease-(--ease-out) group-data-[state=live]/scene:opacity-0 motion-reduce:transition-none" />
      </div>
    </div>
  );
}

// Starts the scene on show, pauses it on hide, and never lets a failure reach React: anything that
// goes wrong leaves the still drawing up, and the next show tries again on a fresh canvas.
function heroScene(host: HTMLElement | null, setState: (state: State) => void) {
  let scene: { handle: SceneHandle; canvas: HTMLCanvasElement } | null = null;
  let loading = false;
  let shown = false;
  let disposed = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const onMotion = () => scene?.handle.setStill(reduced.matches);

  const fail = (error: unknown) => {
    console.warn("[hero-scene] showing the static drawing:", error);
    if (!disposed) setState("fallback");
  };
  const drop = () => {
    if (!scene) return;
    scene.handle.dispose();
    scene.canvas.remove();
    scene = null;
  };
  const start = () => {
    if (!host || loading || scene) return;
    loading = true;
    setState("pending");
    import("./hero-scene/start-scene")
      .then(({ startHeroScene }) => {
        loading = false;
        // Hidden or gone while three.js loaded: the next show starts it.
        if (!shown || disposed || scene) return;
        const canvas = document.createElement("canvas");
        canvas.className = CANVAS_CLASS;
        canvas.tabIndex = -1;
        host.append(canvas);
        try {
          const handle = startHeroScene(canvas, host, {
            still: reduced.matches,
            onFirstFrame: () => !disposed && setState("live"),
            onFailure: fail,
            onRestore: () => !disposed && setState("pending"),
          });
          scene = { handle, canvas };
        } catch (error) {
          canvas.remove();
          fail(error);
        }
      })
      .catch((error: unknown) => {
        loading = false;
        fail(error);
      });
  };

  return {
    show() {
      shown = true;
      reduced.addEventListener("change", onMotion);
      // Lost while away and never restored: start over rather than keep a dead canvas.
      if (scene?.handle.isLost()) drop();
      if (scene) {
        scene.handle.setStill(reduced.matches);
        scene.handle.show();
      } else start();
    },
    hide() {
      shown = false;
      reduced.removeEventListener("change", onMotion);
      scene?.handle.hide();
    },
    dispose() {
      disposed = true;
      shown = false;
      reduced.removeEventListener("change", onMotion);
      drop();
    },
  };
}
