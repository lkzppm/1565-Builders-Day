"use client";

import { MotionConfig, motion } from "motion/react";
import type { ReactNode } from "react";

// Content that fades up once when it scrolls into view; a plain fade under reduced motion.
// For marketing surfaces, not UI someone uses every day.
// The starting style is the same on the server and the client (no useReducedMotion() branch in
// render, which hydrated with a different style attribute); reducedMotion="user" drops the rise.
export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        className={className}
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "0px 0px -12% 0px" }}
        transition={{ type: "spring", bounce: 0, duration: 0.7, delay }}
      >
        {children}
      </motion.div>
    </MotionConfig>
  );
}
