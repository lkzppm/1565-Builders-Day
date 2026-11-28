"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { useRetained } from "@/lib/use-retained";
import type { CameraFeed } from "./camera-feed";
import { type BackdropHandle, type ShaderVariant, startBackdrop } from "./start-backdrop";

type State = "pending" | "live" | "fallback";

// A WebGPU backdrop for the section around it: put it first inside a positioned element (the
// pointer is read from that element). The canvas fades in after its first frame; without WebGPU,
// or if the device is lost, a CSS dot grid shows instead, or `fallback` when given. One still
// frame under reduced motion. `camera` feeds a scene's camera to shaders that continue it (city).
// The GPU device outlives a hidden route (lib/use-retained.ts), so coming back redraws at once.
export function GpuBackdrop({
  variant = "halftone",
  interactive = true,
  camera,
  fallback,
  className,
}: {
  variant?: ShaderVariant;
  interactive?: boolean;
  camera?: CameraFeed;
  fallback?: ReactNode;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<BackdropHandle | null>(null);
  const initial = useRef(variant);
  const [state, setState] = useState<State>("pending");

  useRetained(() => {
    const el = host.current;
    const cv = canvas.current;
    if (!el || !cv || !("gpu" in navigator)) {
      setState("fallback");
      return { show() {}, hide() {}, dispose() {} };
    }
    const h = startBackdrop(cv, el.parentElement ?? el, {
      variant: initial.current,
      still: matchMedia("(prefers-reduced-motion: reduce)").matches,
      interactive,
      camera,
      onFirstFrame: () => setState("live"),
      onFailure: (error) => {
        console.warn("[backdrop] falling back to CSS:", error);
        setState("fallback");
      },
    });
    handle.current = h;
    return {
      // The first frame is requested by startBackdrop itself; later shows redraw.
      show: () => h.show(),
      // Off screen the loop stops by itself (IntersectionObserver); nothing to release yet.
      hide() {},
      dispose() {
        h.dispose();
        if (handle.current === h) handle.current = null;
      },
    };
  }, [interactive, camera]);

  useEffect(() => {
    handle.current?.setVariant(variant);
  }, [variant]);

  return (
    <div
      ref={host}
      aria-hidden="true"
      data-state={state}
      data-variant={variant}
      className={`backdrop ${className ?? ""}`}
    >
      {fallback === undefined ? (
        <div className="backdrop-fallback" />
      ) : (
        <div
          className="absolute inset-0 transition-opacity duration-[600ms] ease-(--ease-out) motion-reduce:transition-none"
          style={{ opacity: state === "fallback" ? 1 : 0 }}
        >
          {fallback}
        </div>
      )}
      <canvas ref={canvas} className="backdrop-canvas" />
    </div>
  );
}
