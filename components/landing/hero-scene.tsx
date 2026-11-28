"use client";

import { useEffect, useRef, useState } from "react";
import { HeroSceneFallback } from "./hero-scene/fallback";

type State = "pending" | "live" | "fallback";

// The landing hero's 3D diorama: a slice of a Rio street with a BRT and a city bus passing the stop
// and a metro train in the tunnel below, modelled in three.js from primitives (hero-scene/build.ts).
// three.js loads after first paint through a dynamic import; until the first frame, and whenever
// WebGL is missing or lost, a static token-colored drawing shows instead. Decorative: aria-hidden,
// never focusable, no pointer capture. One still frame under prefers-reduced-motion.
export function HeroScene({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<State>("pending");

  useEffect(() => {
    const el = host.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    let disposed = false;
    let handle: { setStill: (still: boolean) => void; dispose: () => void } | null = null;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const fail = (error: unknown) => {
      console.warn("[hero-scene] showing the static drawing:", error);
      if (!disposed) setState("fallback");
    };
    import("./hero-scene/start-scene")
      .then(({ startHeroScene }) => {
        if (disposed) return;
        handle = startHeroScene(cv, el, {
          still: reduced.matches,
          onFirstFrame: () => !disposed && setState("live"),
          onFailure: fail,
          onRestore: () => !disposed && setState("pending"),
        });
      })
      .catch(fail);
    const onMotion = () => handle?.setStill(reduced.matches);
    reduced.addEventListener("change", onMotion);
    return () => {
      disposed = true;
      reduced.removeEventListener("change", onMotion);
      handle?.dispose();
      handle = null;
    };
  }, []);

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
        <canvas
          ref={canvas}
          tabIndex={-1}
          className="absolute inset-0 block h-full w-full opacity-0 transition-opacity duration-300 ease-(--ease-out) group-data-[state=live]/scene:opacity-100 motion-reduce:transition-none"
        />
      </div>
    </div>
  );
}
