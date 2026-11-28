"use client";

import { MotionConfig, motion, stagger, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

// One entrance for a group: its items rise in one after another when it scrolls into view. The
// delays ease out, so a long group doesn't keep the last item waiting.
export function Stagger({
  children,
  className,
  gap = 0.06,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  gap?: number;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      variants={{
        hidden: {},
        show: {
          transition: {
            delayChildren: reduce ? 0 : stagger(gap, { startDelay: delay, ease: "easeOut" }),
          },
        },
      }}
    >
      {children}
    </motion.div>
  );
}

// The hidden style is the same on the server and the client (a useReducedMotion() branch here
// hydrated with a different style attribute); reducedMotion="user" drops the rise.
export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className={className}
        variants={{
          hidden: { opacity: 0, y: 16 },
          show: { opacity: 1, y: 0, transition: { type: "spring", bounce: 0, duration: 0.6 } },
        }}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}
