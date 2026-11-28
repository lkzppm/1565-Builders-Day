// The citizen search: bus and BRT lines, the metro, its stations, neighborhoods and landmarks. The
// screen rebuilds it on every reading (about every 20 s) with the same busLines array, so the
// static part (catalog.ts) is reused and a rebuild only recounts the vehicles.

import type { MetroLineId } from "@/lib/traffic/metro";
import type { VehicleMode } from "@/lib/traffic/types";
import {
  boundsOf,
  type Entry,
  LAYERS,
  type LineCatalog,
  lineCatalog,
  lineDoc,
  linesNear,
  metersBetween,
  metroCatalog,
  placeCatalog,
  terminals,
} from "./catalog";
import { looksLikeLineNumber, matchTier, naturalCompare, normalize } from "./text";
import type { SearchIndex, SearchInput, SearchResult } from "./types";

export type { SearchIndex, SearchInput, SearchKind, SearchResult } from "./types";

/** A line seen in the reading: how many vehicles, and where (for lines with no planned path). */
type Seen = {
  count: number;
  mode: VehicleMode;
  name: string | null;
  points: [number, number][];
};

/** A line seen alone still gets a frame a person can read, about 700 m across. */
const MIN_HALF_SPAN = 0.003;

const STATION_RADIUS_METERS = 800;
const NEAR_LIMIT = 12;

const busiestFirst = (a: SearchResult, b: SearchResult) =>
  (b.vehicles ?? -1) - (a.vehicles ?? -1) || naturalCompare(a.title, b.title);

export function buildSearchIndex({ snapshot, busLines }: SearchInput): SearchIndex {
  const seen = new Map<string, Seen>();
  const trains = new Map<MetroLineId, number>();
  let anyTrain = false;
  for (const vehicle of snapshot?.vehicles ?? []) {
    if (!vehicle.line) continue;
    if (vehicle.mode === "metro") {
      anyTrain = true;
      const id = vehicle.line as MetroLineId;
      trains.set(id, (trains.get(id) ?? 0) + 1);
      continue;
    }
    const known = seen.get(vehicle.line);
    if (known) {
      known.count++;
      known.points.push([vehicle.lng, vehicle.lat]);
    } else {
      seen.set(vehicle.line, {
        count: 1,
        mode: vehicle.mode,
        name: vehicle.lineName,
        points: [[vehicle.lng, vehicle.lat]],
      });
    }
  }

  const catalog: LineCatalog | null = busLines ? lineCatalog(busLines) : null;
  const lineEntries: Entry[] = [];
  for (const item of catalog?.lines ?? []) {
    lineEntries.push({
      doc: item.doc,
      result: {
        id: `linha:${item.line}`,
        kind: "linha",
        title: item.line,
        subtitle: item.subtitle,
        line: item.line,
        mode: item.mode,
        vehicles: seen.get(item.line)?.count ?? 0,
        estimated: false,
        // The same object on every rebuild, so the map does not fly again on each reading.
        focus: item.focus,
        layers: LAYERS[item.mode],
      },
    });
  }
  for (const [number, item] of seen) {
    if (catalog?.byNumber.has(number)) continue;
    const mode = item.mode === "brt" ? "brt" : "onibus";
    const subtitle = item.name ? terminals(item.name) : "";
    const box = boundsOf(item.points);
    const lng = (box.west + box.east) / 2;
    const lat = (box.south + box.north) / 2;
    const halfLng = Math.max(MIN_HALF_SPAN, (box.east - box.west) / 2);
    const halfLat = Math.max(MIN_HALF_SPAN, (box.north - box.south) / 2);
    lineEntries.push({
      doc: lineDoc(number, subtitle, mode),
      result: {
        id: `linha:${number}`,
        kind: "linha",
        title: number,
        subtitle,
        line: number,
        mode,
        vehicles: item.count,
        estimated: false,
        focus: {
          kind: "bounds",
          west: lng - halfLng,
          east: lng + halfLng,
          south: lat - halfLat,
          north: lat + halfLat,
        },
        layers: LAYERS[mode],
      },
    });
  }

  const metro = metroCatalog();
  const metroEntries: Entry[] = metro.lines.map((item) => ({
    doc: item.doc,
    result: { ...item.result, vehicles: anyTrain ? (trains.get(item.id) ?? 0) : null },
  }));
  const places = placeCatalog();
  const entries: Entry[] = [...metroEntries, ...metro.stations, ...places, ...lineEntries];
  const byId = new Map(entries.map((entry) => [entry.result.id, entry.result]));

  function suggestions(limit: number) {
    const busiest = lineEntries
      .map((entry) => entry.result)
      .filter((result) => (result.vehicles ?? 0) > 0)
      .sort(busiestFirst)
      .slice(0, 3);
    const picks = [byId.get("lugar:centro"), byId.get("lugar:copacabana")].filter(
      (result): result is SearchResult => Boolean(result),
    );
    return [...metroEntries.map((entry) => entry.result), ...busiest, ...picks].slice(0, limit);
  }

  return {
    search(query, limit = 8) {
      const folded = normalize(query);
      if (!folded) return suggestions(limit);
      const tokens = folded.split(" ");
      const numeric = looksLikeLineNumber(folded);
      // A number means a line; words mean a place first (the neighborhood before its station),
      // then the lines that serve it.
      const group = (result: SearchResult) => {
        const isLine = result.kind === "linha" || result.kind === "metro";
        if (numeric) return isLine ? 0 : 1;
        return isLine ? 2 : result.kind === "lugar" ? 0 : 1;
      };
      const hits: { tier: number; group: number; result: SearchResult }[] = [];
      for (const { doc, result } of entries) {
        const tier = matchTier(doc, folded, tokens, numeric);
        if (tier >= 0) hits.push({ tier, group: group(result), result });
      }
      hits.sort(
        (a, b) =>
          (numeric ? a.group - b.group || a.tier - b.tier : a.tier - b.tier || a.group - b.group) ||
          busiestFirst(a.result, b.result),
      );
      return hits.slice(0, limit).map((hit) => hit.result);
    },

    byId: (id) => byId.get(id) ?? null,

    near(lng, lat, radiusMeters = 400) {
      const found: SearchResult[] = [];
      if (catalog) {
        for (const index of linesNear(catalog, lng, lat, radiusMeters)) {
          const result = byId.get(`linha:${catalog.lines[index].line}`);
          if (result) found.push(result);
        }
      }
      for (const item of metro.lines) {
        const close = metro.stations.some(
          (station) =>
            station.lines.includes(item.id) &&
            metersBetween(lng, lat, station.lng, station.lat) <= STATION_RADIUS_METERS,
        );
        const result = byId.get(item.result.id);
        if (close && result) found.push(result);
      }
      return found.sort(busiestFirst).slice(0, NEAR_LIMIT);
    },
  };
}
