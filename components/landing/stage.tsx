"use client";

import { type ReactNode, useEffect, useRef } from "react";

// The wrapper every landing figure sits in. Its motion is CSS (styles/landing.css): entrances
// (".en") and loops (".lp"). The server renders the still frame, drawn to be the informative one.
// On mount, a figure still below the fold is armed (data-armed: its entrance pieces hide); the
// first time it is well in view it runs (data-run: the entrance plays once, the loops attach),
// and its loops play only while it is on screen and the tab is visible (data-live). A figure
// already in view at mount skips its entrance; under reduced motion nothing moves at all.
export function Stage({ children, className }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!still && el.getBoundingClientRect().top > window.innerHeight * 0.9) el.dataset.armed = "";
    let visible = false;
    const sync = () => {
      if (visible && !document.hidden) el.dataset.live = "";
      else delete el.dataset.live;
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visible = entry.isIntersecting;
          const seen =
            entry.intersectionRatio >= 0.4 ||
            entry.intersectionRect.height >= window.innerHeight * 0.45;
          if (visible && seen) el.dataset.run = "";
        }
        sync();
      },
      { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.6] },
    );
    io.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return (
    <div ref={root} className={`fig-stage ${className ?? ""}`}>
      {children}
    </div>
  );
}
