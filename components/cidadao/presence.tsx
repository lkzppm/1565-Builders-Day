"use client";

import { motion, useIsPresent, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

// The same curve as --ease-out (styles/tokens.css); Motion needs the numbers.
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/** A panel or card leaving: a short fade. It enters as before (CSS @starting-style). */
export const FADE_EXIT = { opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } };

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
