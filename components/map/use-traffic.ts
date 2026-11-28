"use client";

import { useEffect, useState } from "react";
import { metroTrains } from "@/lib/traffic/metro";
import type { TrafficSnapshot } from "@/lib/traffic/types";

const POLL_MS = 20_000;
// A reading younger than this is shown as is instead of fetched again.
const FRESH_MS = POLL_MS / 2;

export type TrafficStatus =
  | { state: "loading" }
  | { state: "live" }
  | { state: "error"; message: string };

// The latest reading, shared by every view (the painel and the citizen map) and kept across
// navigations: a view that mounts, or comes back from a hidden route, shows it at once and only
// fetches when it is due. One request at a time, however many views ask.
let latest: { snapshot: TrafficSnapshot; at: number } | null = null;
let inflight: Promise<TrafficSnapshot> | null = null;

function fetchSnapshot(): Promise<TrafficSnapshot> {
  inflight ??= (async () => {
    try {
      const response = await fetch("/api/traffic");
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
      latest = { snapshot: body as TrafficSnapshot, at: Date.now() };
      return latest.snapshot;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

// The estimated metro trains (lib/traffic/metro.ts) are added on the client, at the moment a view
// takes a reading, so components see them in snapshot.vehicles (marked `estimated`) while the
// shared reading, the server's snapshot, its congestion cells and the analyst's tools only ever
// hold GPS fixes.
const withMetro = (live: TrafficSnapshot): TrafficSnapshot => ({
  ...live,
  vehicles: [...live.vehicles, ...metroTrains(Date.now())],
});

/** Polls /api/traffic while the tab is visible. */
export function useTraffic() {
  // No reading on the server or at hydration (`latest` is only set by an effect), so the first
  // client render matches the HTML; a client navigation starts from the shared reading.
  const [snapshot, setSnapshot] = useState<TrafficSnapshot | null>(() =>
    latest ? withMetro(latest.snapshot) : null,
  );
  const [status, setStatus] = useState<TrafficStatus>(() =>
    latest ? { state: "live" } : { state: "loading" },
  );

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const next =
          latest && Date.now() - latest.at < FRESH_MS ? latest.snapshot : await fetchSnapshot();
        if (cancelled) return;
        setSnapshot(withMetro(next));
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
