"use client";

import { useEffect, useState } from "react";
import type { TrafficSnapshot } from "@/lib/traffic/types";

const blank = (snapshot: TrafficSnapshot): TrafficSnapshot => ({
  ...snapshot,
  vehicles: [],
  cells: [],
});

/** True when `next` does not continue `last`: another source, or the replay looped back to its start. */
export function breaksTimeline(last: TrafficSnapshot, next: TrafficSnapshot): boolean {
  if (last.source !== next.source) return true;
  return Boolean(last.simulated && next.simulated && next.simulated.at < last.simulated.at);
}

type State = { from: TrafficSnapshot | null; shown: TrafficSnapshot | null; pending: boolean };

/**
 * The reading the map draws. The map glides every bus from where it was drawn to its new fix
 * (components/map/vehicle-motion.ts), keyed by vehicle id, and the replay has the same ids as the
 * live feed. So a reading that doesn't continue the one drawn (the replay looping back 30 minutes,
 * or a switch between live and simulation) reaches the map first with no vehicles, for one frame:
 * the map forgets where they were and places them instead of sliding them across the city. While
 * another source loads, the map shows none of the old one's vehicles.
 */
export function useMapReading(snapshot: TrafficSnapshot | null): TrafficSnapshot | null {
  const [state, setState] = useState<State>({ from: snapshot, shown: snapshot, pending: false });
  let next = state;
  if (snapshot === null) {
    if (state.shown && state.shown.vehicles.length > 0) {
      next = { ...state, shown: blank(state.shown), pending: false };
    }
  } else if (snapshot !== state.from) {
    const cleared = state.shown !== null && state.shown.vehicles.length === 0;
    const jump = state.from !== null && !cleared && breaksTimeline(state.from, snapshot);
    next = { from: snapshot, shown: jump ? blank(snapshot) : snapshot, pending: jump };
  }
  if (next !== state) setState(next);

  useEffect(() => {
    if (!state.pending) return;
    const frame = requestAnimationFrame(() =>
      setState((now) => (now.pending ? { ...now, shown: now.from, pending: false } : now)),
    );
    return () => cancelAnimationFrame(frame);
  }, [state.pending]);

  return next.shown;
}
