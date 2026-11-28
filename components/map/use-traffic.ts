"use client";

import { useEffect, useState } from "react";
import type { TrafficSnapshot } from "@/lib/traffic/types";

const POLL_MS = 20_000;

export type TrafficStatus =
  | { state: "loading" }
  | { state: "live" }
  | { state: "error"; message: string };

/** Polls /api/traffic while the tab is visible. */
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
        setSnapshot(body as TrafficSnapshot);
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
