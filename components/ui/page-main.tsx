"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";

// A route's <main>. Next.js keeps the routes you leave mounted but hidden (React <Activity>,
// display: none), and CSS animations restart when an element is displayed again: without this,
// the landing's entrance would replay on every return. Once the route has been on screen and is
// hidden, <main data-revisit> turns entrances off (app/globals.css), so it comes back as it was
// left. The page transition itself (<ViewTransition> in page.tsx) still plays.
export function PageMain({ children, className }: { children: ReactNode; className?: string }) {
  const main = useRef<HTMLElement>(null);
  const shown = useRef(false);

  useLayoutEffect(() => {
    const element = main.current;
    // Marked a frame later, so the cleanup Strict Mode runs right after mounting doesn't count.
    const frame = requestAnimationFrame(() => {
      shown.current = true;
    });
    return () => {
      cancelAnimationFrame(frame);
      if (shown.current && element) element.dataset.revisit = "";
    };
  }, []);

  return (
    <main ref={main} className={className}>
      {children}
    </main>
  );
}
