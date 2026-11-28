"use client";

import { type ComponentProps, useEffect, useRef } from "react";

// A card lit by a soft light that follows a mouse across it (styles/site.css, .spotlight).
// The position is written once per frame, on the card itself, so nothing else restyles.
export function Spotlight({ className, children, ...props }: ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const { clientX, clientY } = event;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const box = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${clientX - box.left}px`);
        el.style.setProperty("--my", `${clientY - box.top}px`);
      });
    };
    el.addEventListener("pointermove", move);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", move);
    };
  }, []);
  return (
    <div ref={ref} {...props} className={`spotlight ${className ?? ""}`}>
      {children}
    </div>
  );
}
