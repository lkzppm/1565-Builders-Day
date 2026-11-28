import { aggregateCells } from "./grid";
import { fetchSmtrVehicles } from "./smtr";
import { createSpeedTracker } from "./track-speed";
import type { TrafficSnapshot } from "./types";

// One upstream fetch per window however many tabs (or agent tool calls) ask: the feeds are rate
// limited and only move every ~30 s anyway.
const TTL_SECONDS = 15;
let cached: Promise<TrafficSnapshot> | null = null;
let cachedAt = 0;
// Lives as long as the server instance: each reading is measured against the ones before it.
const tracker = createSpeedTracker();

export function getTrafficSnapshot(): Promise<TrafficSnapshot> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && now - cachedAt < TTL_SECONDS) return cached;
  cachedAt = now;
  const request = fetchSmtrVehicles(now).then((fixes): TrafficSnapshot => {
    const vehicles = tracker.measure(fixes, now);
    return { source: "smtr-gtfs-rt", fetchedAt: now, vehicles, cells: aggregateCells(vehicles) };
  });
  cached = request;
  // A failed fetch must not be served for the rest of the window.
  request.catch(() => {
    if (cached === request) cached = null;
  });
  return request;
}

// The page polls /api/traffic, so the instance behind it holds the fixes of the last minutes and
// measures speed by displacement. An agent run can land on another instance, with no history and
// only instant speeds: reading through that endpoint gives the agents the numbers on the map.
async function readShared(url: string): Promise<TrafficSnapshot> {
  try {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as Partial<TrafficSnapshot>;
    if (!Array.isArray(body.vehicles) || !Array.isArray(body.cells))
      throw new Error("not a reading");
    return body as TrafficSnapshot;
  } catch {
    return getTrafficSnapshot();
  }
}

/**
 * A reader that fetches once and keeps answering with that snapshot. An agent run lasts longer
 * than the cache window: without this, two agents checking each other would read different fleets.
 * `sharedUrl` is this deployment's /api/traffic; without it the reading is taken in this instance.
 */
export function pinSnapshot(sharedUrl?: string): () => Promise<TrafficSnapshot> {
  let pinned: Promise<TrafficSnapshot> | null = null;
  return () => {
    if (!pinned) {
      const request = sharedUrl ? readShared(sharedUrl) : getTrafficSnapshot();
      pinned = request;
      // A failed fetch is not pinned: the next tool call tries again.
      request.catch(() => {
        if (pinned === request) pinned = null;
      });
    }
    return pinned;
  };
}
