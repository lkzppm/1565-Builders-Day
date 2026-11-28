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

/** "live": the SMTR feeds now. "replay": a past day of real SMTR GPS, replayed (lib/traffic/replay.ts). */
export type TrafficSource = "live" | "replay";

const URLS: Record<TrafficSource, string> = {
  live: "/api/traffic",
  replay: "/api/traffic?fonte=replay",
};

type Cache = {
  latest: { snapshot: TrafficSnapshot; at: number } | null;
  inflight: Promise<TrafficSnapshot> | null;
};

// The latest reading of each source, shared by every view (the painel and the citizen map) and
// kept across navigations: a view that mounts, or comes back from a hidden route, shows it at once
// and only fetches when it is due. One request at a time per source, however many views ask. The
// sources never share a cache, so a replayed frame can't be shown as a live one or the reverse.
const caches: Record<TrafficSource, Cache> = {
  live: { latest: null, inflight: null },
  replay: { latest: null, inflight: null },
};

function fetchSnapshot(source: TrafficSource): Promise<TrafficSnapshot> {
  const cache = caches[source];
  cache.inflight ??= (async () => {
    try {
      const response = await fetch(URLS[source]);
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
      cache.latest = { snapshot: body as TrafficSnapshot, at: Date.now() };
      return cache.latest.snapshot;
    } finally {
      cache.inflight = null;
    }
  })();
  return cache.inflight;
}

// The estimated metro trains (lib/traffic/metro.ts) are added on the client, at the moment a view
// takes a reading, so components see them in snapshot.vehicles (marked `estimated`) while the
// shared reading, the server's snapshot, its congestion cells and the analyst's tools only ever
// hold GPS fixes. A replay places them at the simulated instant, stamped on the wall clock like
// the replayed buses, so the freshness filters treat both alike.
const withMetro = (reading: TrafficSnapshot): TrafficSnapshot => {
  const simulated = reading.simulated;
  const trains = simulated
    ? metroTrains(simulated.at * 1000).map((train) => ({
        ...train,
        timestamp: train.timestamp - simulated.at + reading.fetchedAt,
      }))
    : metroTrains(Date.now());
  return { ...reading, vehicles: [...reading.vehicles, ...trains] };
};

type View = { source: TrafficSource; snapshot: TrafficSnapshot | null; status: TrafficStatus };

// No reading on the server or at hydration (`latest` is only set by an effect), so the first
// client render matches the HTML; a client navigation starts from the shared reading.
function viewOf(source: TrafficSource): View {
  const latest = caches[source].latest;
  return latest
    ? { source, snapshot: withMetro(latest.snapshot), status: { state: "live" } }
    : { source, snapshot: null, status: { state: "loading" } };
}

/** Polls /api/traffic (or its replay) while the tab is visible. */
export function useTraffic(source: TrafficSource = "live") {
  const [view, setView] = useState<View>(() => viewOf(source));
  // A new source replaces the reading in the same render, before anything paints: no frame shows
  // the other source's vehicles.
  let current = view;
  if (view.source !== source) {
    current = viewOf(source);
    setView(current);
  }

  useEffect(() => {
    let cancelled = false;
    const cache = caches[source];
    const load = async () => {
      if (document.hidden) return;
      try {
        const next =
          cache.latest && Date.now() - cache.latest.at < FRESH_MS
            ? cache.latest.snapshot
            : await fetchSnapshot(source);
        if (cancelled) return;
        setView({ source, snapshot: withMetro(next), status: { state: "live" } });
      } catch (error) {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : "erro";
        setView((prev) => ({ ...prev, source, status: { state: "error", message } }));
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
  }, [source]);

  return { snapshot: current.snapshot, status: current.status };
}
