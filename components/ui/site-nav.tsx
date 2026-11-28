"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { NAV } from "@/lib/site";

// The tabs: a pill follows the pointer from tab to tab, and a dot slides to the current page on
// every navigation. Both are Motion layout animations (transform-only).
export function SiteNav() {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const [hovered, setHovered] = useState<string | null>(null);
  const spring = reduce
    ? { duration: 0 }
    : ({ type: "spring", duration: 0.4, bounce: 0.15 } as const);

  return (
    <nav aria-label="Principal" className="flex items-center gap-1 max-[26rem]:gap-0">
      {NAV.map((link) => {
        const active = pathname === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            className="nav-link"
            aria-current={active ? "page" : undefined}
            // A tap has no hover: the pill would stay stuck on the tapped tab.
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") setHovered(link.href);
            }}
            onPointerLeave={() => setHovered(null)}
            onFocus={() => setHovered(link.href)}
            onBlur={() => setHovered(null)}
          >
            <AnimatePresence>
              {hovered === link.href ? (
                <motion.span
                  layoutId="nav-hover"
                  className="nav-hover"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={spring}
                />
              ) : null}
            </AnimatePresence>
            <span className="nav-link-label">{link.label}</span>
            {active ? (
              <motion.span layoutId="nav-dot" className="nav-dot" transition={spring} />
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
