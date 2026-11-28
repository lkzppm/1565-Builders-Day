"use client";

import { useEffect, useState } from "react";
import { metroTrains } from "@/lib/traffic/metro";
import type { TrafficSnapshot } from "@/lib/traffic/types";

const POLL_MS = 20_000;

export type TrafficStatus =
  | { state: "loading" }
  | { state: "live" }
  | { state: "error"; message: string };

/**
 * Polls /api/traffic while the tab is visible. The estimated metro trains (lib/traffic/metro.ts)
 * are added here, on the client, so components see them in snapshot.vehicles (marked
 * `estimated`) while the server's snapshot, its congestion cells and the analyst's tools only
 * ever hold GPS fixes.
 */
export function useTraffic() {
  const [snapshot, setSnapshot] = useState<TrafficSnapshot | null>(null);
  const [status, setStatus] = useState<TrafficStatus>({ state: "loading" });

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/traffic");
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
        if (cancelled) return;
        const live = body as TrafficSnapshot;
        setSnapshot({ ...live, vehicles: [...live.vehicles, ...metroTrains(Date.now())] });
        setStatus({ state: "live" });
      } catch (error) {
        if (cancelled) return;
        setStatus({ state: "error", message: error instanceof Error ? error.message : "erro" });
      }
    };
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  return { snapshot, status };
}
