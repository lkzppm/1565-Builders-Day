import { aggregateCells } from "./grid";
import { fetchSmtrVehicles } from "./smtr";
import type { TrafficSnapshot } from "./types";

// One upstream fetch per window however many tabs (or agent tool calls) ask: the feeds are rate
// limited and only move every ~30 s anyway.
const TTL_SECONDS = 15;
let cached: Promise<TrafficSnapshot> | null = null;
let cachedAt = 0;

export function getTrafficSnapshot(): Promise<TrafficSnapshot> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && now - cachedAt < TTL_SECONDS) return cached;
  cachedAt = now;
  const request = fetchSmtrVehicles(now).then(
    (vehicles): TrafficSnapshot => ({
      source: "smtr-gtfs-rt",
      fetchedAt: now,
      vehicles,
      cells: aggregateCells(vehicles),
    }),
  );
  cached = request;
  // A failed fetch must not be served for the rest of the window.
  request.catch(() => {
    if (cached === request) cached = null;
  });
  return request;
}

/**
 * A reader that fetches once and keeps answering with that snapshot. An agent run lasts longer
 * than the cache window: without this, two agents checking each other would read different fleets.
 */
export function pinSnapshot(): () => Promise<TrafficSnapshot> {
  let pinned: Promise<TrafficSnapshot> | null = null;
  return () => {
    if (!pinned) {
      const request = getTrafficSnapshot();
      pinned = request;
      // A failed fetch is not pinned: the next tool call tries again.
      request.catch(() => {
        if (pinned === request) pinned = null;
      });
    }
    return pinned;
  };
}
