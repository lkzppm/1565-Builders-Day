"use client";

import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

// Shared motion for the inspector. Everything here runs inside <MotionConfig reducedMotion="user">
// (inspector.tsx), so under reduced motion the rises and layout slides drop and only fades remain.

/** The same curve as --ease-out (styles/tokens.css); Motion needs the numbers. */
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/** Siblings below a list that grows or shrinks slide to their new place instead of jumping. */
export const SLIDE = { layout: { duration: 0.22, ease: EASE_OUT } } as const;

/**
 * A list row that fades and rises in when it joins (a "Mostrar todos" reveal, or a new reading)
 * and fades out when it leaves. Rows past `limit` are the revealed ones: they wave in, with gaps
 * that shrink as the group goes on, and the whole wave stays under 300 ms.
 */
export function rowMotion(index: number, limit: number) {
  const step = Math.max(0, index - limit);
  const delay = step === 0 ? 0 : Math.min(0.1, 0.035 * Math.sqrt(step));
  return {
    layout: "position" as const,
    initial: { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT, delay } },
    exit: { opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } },
    transition: SLIDE,
  };
}

/**
 * Crossfades its content when `value` changes (a state, a tally between readings); the same value
 * on a new reading renders nothing new, so an unchanged reading never animates.
 */
export function Swap({
  value,
  children,
  block = false,
}: {
  value: string;
  children: ReactNode;
  block?: boolean;
}) {
  return (
    <span className={block ? "it-swap it-swap-block" : "it-swap"}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          className="it-swap-item"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.18, ease: EASE_OUT } }}
          exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } }}
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** A small pill that fades and grows in from 96 % when it appears (the "Fora desta leitura" note). */
export function Appear({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {show ? (
        <motion.span
          key="shown"
          className="it-lost"
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1, transition: { duration: 0.2, ease: EASE_OUT } }}
          exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } }}
        >
          {children}
        </motion.span>
      ) : null}
    </AnimatePresence>
  );
}
