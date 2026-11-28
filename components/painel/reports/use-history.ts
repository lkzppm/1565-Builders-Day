"use client";

import { useEffect, useSyncExternalStore } from "react";
import { emptyHistory, sessionHistory } from "@/lib/painel/history";
import type { CityMetrics, Sample, SwarmMetrics } from "@/lib/painel/metrics";
import { sampleOf } from "@/lib/painel/metrics";
import type { Swarm } from "@/lib/swarm/types";
import type { TrafficSnapshot } from "@/lib/traffic/types";

/**
 * Adds this reading to the session's history. Called by the city strip, which is always mounted,
 * so the history keeps growing while the reports panel is closed.
 */
export function useRecordHistory(
  snapshot: TrafficSnapshot | null,
  swarm: Swarm | null,
  city: CityMetrics,
  agents: SwarmMetrics,
) {
  useEffect(() => {
    // The tree must be the one built from this reading, or the sample would mix two readings.
    if (!snapshot || !swarm || swarm.tick !== snapshot.fetchedAt) return;
    sessionHistory.push(sampleOf(snapshot, city, agents));
  }, [snapshot, swarm, city, agents]);
}

/** The session's samples, oldest first. */
export function useHistory(): readonly Sample[] {
  return useSyncExternalStore(sessionHistory.subscribe, sessionHistory.getSnapshot, emptyHistory);
}
