"use client";

import { useState } from "react";
import type { Problem } from "@/lib/painel/problems";
import { reconcile } from "./tour-order";

type TourState = {
  open: boolean;
  /** The problems list the slides were last reconciled with. */
  seen: Problem[] | null;
  slides: Problem[];
  page: number;
};

const CLOSED: TourState = { open: false, seen: null, slides: [], page: 1 };

export type Tour = {
  /** The problems in tour order: the freshest copy of each, or the last one seen when it is gone. */
  slides: Problem[];
  /** 1-based. */
  page: number;
  setPage: (page: number) => void;
  /** The slide shown, or null when there are none. */
  current: Problem | null;
  /** The slide shown is gone from this reading: the card shows its last copy. */
  lost: boolean;
};

/**
 * The tour of critical problems ("Agora no Rio"). It keeps its own order, frozen when it opens:
 * the problems are recomputed on every reading and may come in another order. Opening always
 * starts at the first problem.
 */
export function useTour(problems: Problem[], open: boolean): Tour {
  const [state, setState] = useState<TourState>(CLOSED);

  // Adjusted during render, not in an effect: the slides follow the reading in the same paint.
  let next = state;
  if (open !== state.open) {
    next = open ? { open, seen: problems, slides: problems, page: 1 } : CLOSED;
  } else if (open && problems !== state.seen) {
    const shown = state.slides[state.page - 1]?.id ?? null;
    const fresh = new Map(problems.map((problem) => [problem.id, problem]));
    const old = new Map(state.slides.map((problem) => [problem.id, problem]));
    const slides = reconcile(
      state.slides.map((problem) => problem.id),
      problems,
      shown,
    ).flatMap((id) => {
      const problem = fresh.get(id) ?? old.get(id);
      return problem ? [problem] : [];
    });
    const at = shown ? slides.findIndex((problem) => problem.id === shown) : -1;
    next = { open, seen: problems, slides, page: at >= 0 ? at + 1 : 1 };
  }
  if (next !== state) setState(next);

  const page = Math.min(Math.max(next.page, 1), Math.max(next.slides.length, 1));
  const current = next.slides[page - 1] ?? null;
  const lost = current !== null && !problems.some((problem) => problem.id === current.id);

  return {
    slides: next.slides,
    page,
    setPage: (to) => setState((prev) => (prev.page === to ? prev : { ...prev, page: to })),
    current,
    lost,
  };
}
