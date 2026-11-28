"use client";

import { useMemo, useRef } from "react";
import { buildSwarm } from "@/lib/swarm/build-swarm";
import type { Swarm } from "@/lib/swarm/types";
import type { TrafficSnapshot } from "@/lib/traffic/types";

type History = { current: TrafficSnapshot | null; before: TrafficSnapshot | null };

/** The agent tree of the latest reading, rebuilt when a new reading arrives. */
export function useSwarm(snapshot: TrafficSnapshot | null): Swarm | null {
  // The reading before the current one. It only moves when the GPS reading itself changes: a
  // poll that brings the same reading back, or React running this memo twice in development,
  // must not make a reading its own predecessor (every slow vehicle would look stopped twice).
  const history = useRef<History>({ current: null, before: null });
  return useMemo(() => {
    if (!snapshot) return null;
    const seen = history.current;
    if (seen.current?.fetchedAt !== snapshot.fetchedAt) seen.before = seen.current;
    seen.current = snapshot;
    return buildSwarm(snapshot, seen.before);
  }, [snapshot]);
}
