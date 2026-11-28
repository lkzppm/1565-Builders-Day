"use client";

import { type ReactNode, useLayoutEffect, useRef } from "react";

// A route's <main>. Next.js keeps the routes you leave mounted but hidden (React <Activity>,
// display: none), and CSS animations restart when an element is displayed again: without this,
// the landing's entrance would replay on every return. Once the route has been on screen and is
// hidden, <main data-revisit> turns entrances off (app/globals.css), so it comes back as it was
// left. The page transition itself (<ViewTransition> in page.tsx) still plays.
//
// While the route is hidden, <main data-away> says so. A rule that styles <html> for the route on
// screen has to test it (html:has(.map-screen:not([data-away]))): a hidden route is still in the
// document, so without it the map screens' scroll lock would follow you back to the landing.
export function PageMain({ children, className }: { children: ReactNode; className?: string }) {
  const main = useRef<HTMLElement>(null);
  const shown = useRef(false);

  useLayoutEffect(() => {
    const element = main.current;
    element?.removeAttribute("data-away");
    // Marked a frame later, so the cleanup Strict Mode runs right after mounting doesn't count.
    const frame = requestAnimationFrame(() => {
      shown.current = true;
    });
    return () => {
      cancelAnimationFrame(frame);
      element?.setAttribute("data-away", "");
      if (shown.current && element) element.dataset.revisit = "";
    };
  }, []);

  return (
    <main ref={main} className={className}>
      {children}
    </main>
  );
}
