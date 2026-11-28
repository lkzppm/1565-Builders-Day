"use client";

import { useMemo, useRef } from "react";
import { buildSwarm } from "@/lib/swarm/build-swarm";
import type { Swarm } from "@/lib/swarm/types";
import type { TrafficSnapshot } from "@/lib/traffic/types";

/** The agent tree of the latest reading, rebuilt when a new reading arrives. */
export function useSwarm(snapshot: TrafficSnapshot | null): Swarm | null {
  const previous = useRef<TrafficSnapshot | null>(null);
  return useMemo(() => {
    if (!snapshot) return null;
    const swarm = buildSwarm(snapshot, previous.current);
    previous.current = snapshot;
    return swarm;
  }, [snapshot]);
}
