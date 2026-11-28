"use client";

import { motion, useIsPresent, useReducedMotion } from "motion/react";
import type { ComponentProps, ReactNode } from "react";

// The same curve as --ease-out (styles/tokens.css); Motion needs the numbers.
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/** A panel or card leaving: a short fade. It enters as before (CSS @starting-style). */
export const FADE_EXIT = { opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } };

/**
 * The origin bar coming and going: it rises a little toward the "Para" bar it grows from, and
 * sinks back into it. Transform and opacity only, so the "Para" bar under it never moves. While it
 * leaves it takes no clicks and no focus.
 */
export function BarPresence({
  children,
  ...props
}: { children: ReactNode } & Omit<ComponentProps<typeof motion.div>, "children">) {
  const reduce = useReducedMotion();
  const present = useIsPresent();
  return (
    <motion.div
      {...props}
      inert={!present}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.22, ease: EASE_OUT } }}
      exit={
        reduce
          ? { opacity: 0, transition: { duration: 0.12 } }
          : { opacity: 0, y: 12, scale: 0.98, transition: { duration: 0.16, ease: EASE_OUT } }
      }
    >
      {children}
    </motion.div>
  );
}

/** The swap button: opacity only, so it keeps its place over the seam of the two bars. */
export function FadePresence({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  return (
    <motion.div
      inert={!present}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.22, ease: EASE_OUT } }}
      exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } }}
    >
      {children}
    </motion.div>
  );
}

/**
 * A card above the bars glides to its new place when the origin bar comes or goes under it,
 * instead of jumping once the bar's exit ends (transform only, through Motion's layout).
 */
export function useGlide() {
  const reduce = useReducedMotion();
  return reduce
    ? {}
    : ({
        layout: "position",
        transition: { layout: { duration: 0.22, ease: EASE_OUT } },
      } as const);
}

/** True while the element is leaving: it should not take clicks or focus any more. */
export function useLeaving(): boolean {
  return !useIsPresent();
}

/**
 * Content that was re-planned (swapped ends, another option): it comes in with a short rise and
 * fade instead of snapping. Keyed by the caller on what changed, so a reading that only refreshes
 * the numbers does not replay it.
 */
export function Refresh({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT } }}
    >
      {children}
    </motion.div>
  );
}
