"use client";

import { useEffect, useRef, useState } from "react";
import { type BackdropHandle, type BackdropVariant, startBackdrop } from "./start-backdrop";

type State = "pending" | "live" | "fallback";

// A WebGPU backdrop for the section around it: put it first inside a positioned element (the
// pointer is read from that element). The canvas fades in after its first frame; without WebGPU,
// or if the device is lost, a CSS dot grid shows instead. One still frame under reduced motion.
export function GpuBackdrop({
  variant = "halftone",
  interactive = true,
  className,
}: {
  variant?: BackdropVariant;
  interactive?: boolean;
  className?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<BackdropHandle | null>(null);
  const initial = useRef(variant);
  const [state, setState] = useState<State>("pending");

  useEffect(() => {
    const el = host.current;
    const cv = canvas.current;
    if (!el || !cv) return;
    if (!("gpu" in navigator)) {
      setState("fallback");
      return;
    }
    const h = startBackdrop(cv, el.parentElement ?? el, {
      variant: initial.current,
      still: matchMedia("(prefers-reduced-motion: reduce)").matches,
      interactive,
      onFirstFrame: () => setState("live"),
      onFailure: (error) => {
        console.warn("[backdrop] falling back to CSS:", error);
        setState("fallback");
      },
    });
    handle.current = h;
    return () => {
      h.dispose();
      handle.current = null;
    };
  }, [interactive]);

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
      <div className="backdrop-fallback" />
      <canvas ref={canvas} className="backdrop-canvas" />
    </div>
  );
}
