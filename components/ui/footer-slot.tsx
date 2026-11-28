"use client";

import { useSelectedLayoutSegment } from "next/navigation";
import type { ReactNode } from "react";

/** The screens that are one viewport of map (app/painel, app/mapa): no footer, no page scroll. */
export const FULL_SCREEN_SEGMENTS: readonly string[] = ["painel", "mapa"];

// The footer belongs to pages that scroll. The map screens carry its credit and disclaimer in
// their "Sobre" popover (SiteAbout) instead. Every route here is static, so the segment resolves
// while prerendering and this needs no Suspense.
export function FooterSlot({ children }: { children: ReactNode }) {
  const segment = useSelectedLayoutSegment();
  return segment && FULL_SCREEN_SEGMENTS.includes(segment) ? null : children;
}
