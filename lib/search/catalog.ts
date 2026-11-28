// The parts of the search index that do not change between readings: the metro, its stations and
// the places are built once per session; the bus and BRT lines once per busLines array.

import type { BusLinePath } from "@/lib/traffic/bus-lines";
import { METRO_LINES, type MetroLineId, pointOnTrack } from "@/lib/traffic/metro";
import { NEIGHBORHOODS } from "@/lib/traffic/places";
import type { MapFocus, MapLayerId } from "@/lib/traffic/view";
import { LANDMARKS } from "./landmarks";
import { makeDoc, type SearchDoc, slug } from "./text";
import type { SearchResult } from "./types";

export const M_PER_DEG_LAT = 111_320;
export const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((22.9 * Math.PI) / 180);

export type Bounds = Extract<MapFocus, { kind: "bounds" }>;

export const LAYERS: Record<"onibus" | "brt" | "metro" | "estacao" | "lugar", MapLayerId[]> = {
  onibus: ["onibus"],
  brt: ["brt"],
  metro: ["metro"],
  estacao: ["metro", "onibus", "brt"],
  lugar: ["onibus", "brt", "metro", "trajetos"],
};

/** A result whose fields never change, with what it is matched against. */
export type Entry = { result: SearchResult; doc: SearchDoc };

export function boundsOf(points: Iterable<readonly [number, number]>): Bounds {
  let west = Number.POSITIVE_INFINITY;
  let south = Number.POSITIVE_INFINITY;
  let east = Number.NEGATIVE_INFINITY;
  let north = Number.NEGATIVE_INFINITY;
  for (const [lng, lat] of points) {
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  }
  return { kind: "bounds", west, south, east, north };
}

/** "Uruguai / Tijuca" -> "Uruguai": the terminal as a rider names it. */
const shortStation = (name: string) => name.split(" / ")[0];

const lineNumber = (id: MetroLineId) => id.slice(1);

// --- Metro -----------------------------------------------------------------------------------

export type MetroEntry = Entry & { id: MetroLineId };
export type StationEntry = Entry & { lng: number; lat: number; lines: MetroLineId[] };

let metro: { lines: MetroEntry[]; stations: StationEntry[] } | null = null;

export function metroCatalog() {
  if (metro) return metro;
  const lines: MetroEntry[] = METRO_LINES.map((line) => {
    const title = line.name.match(/Linha \d+/)?.[0] ?? `Linha ${lineNumber(line.id)}`;
    const first = shortStation(line.stations[0].name);
    const last = shortStation(line.stations[line.stations.length - 1].name);
    const subtitle = `${first} ↔ ${last}`;
    return {
      id: line.id,
      doc: makeDoc(title, {
        aliases: `metro ${line.id}`,
        rest: [subtitle, ...line.stations.map((station) => station.name)].join(" "),
      }),
      result: {
        id: `metro:${line.id}`,
        kind: "metro",
        title,
        subtitle,
        line: line.id,
        mode: "metro",
        vehicles: null,
        estimated: true,
        focus: boundsOf(line.path),
        layers: LAYERS.metro,
      },
    };
  });

  // One result per station name: the lines meet at shared stations (Central to Botafogo, General
  // Osório), and a rider looks for the station, not for a line's copy of it.
  const byName = new Map<string, { lng: number; lat: number; lines: MetroLineId[] }>();
  const point = [0, 0, 0];
  for (const line of METRO_LINES) {
    for (const station of line.stations) {
      const known = byName.get(station.name);
      if (known) {
        if (!known.lines.includes(line.id)) known.lines.push(line.id);
        continue;
      }
      pointOnTrack(line, station.at, point);
      byName.set(station.name, { lng: point[0], lat: point[1], lines: [line.id] });
    }
  }
  const stations: StationEntry[] = [...byName].map(([name, { lng, lat, lines: ids }]) => {
    const numbers = ids.map(lineNumber);
    const which =
      numbers.length === 1
        ? `Linha ${numbers[0]}`
        : `Linhas ${numbers.slice(0, -1).join(", ")} e ${numbers[numbers.length - 1]}`;
    const subtitle = `Estação · ${which}`;
    return {
      lng,
      lat,
      lines: ids,
      doc: makeDoc(name, { rest: `${subtitle} metro` }),
      result: {
        id: `estacao:${slug(name)}`,
        kind: "estacao",
        title: name,
        subtitle,
        line: null,
        mode: "metro",
        vehicles: null,
        estimated: false,
        focus: { kind: "point", lng, lat, zoom: 15.5 },
        layers: LAYERS.estacao,
      },
    };
  });
  metro = { lines, stations };
  return metro;
}

// --- Places ----------------------------------------------------------------------------------

let places: Entry[] | null = null;

export function placeCatalog(): Entry[] {
  if (places) return places;
  const place = (
    name: string,
    subtitle: string,
    lng: number,
    lat: number,
    zoom: number,
    aliases = "",
  ): Entry => ({
    doc: makeDoc(name, { aliases, rest: subtitle }),
    result: {
      id: `lugar:${slug(name)}`,
      kind: "lugar",
      title: name,
      subtitle,
      line: null,
      mode: null,
      vehicles: null,
      estimated: false,
      focus: { kind: "point", lng, lat, zoom },
      layers: LAYERS.lugar,
    },
  });
  places = [
    ...NEIGHBORHOODS.map((item) =>
      place(item.name, `Bairro · ${item.zone}`, item.lng, item.lat, 14.5),
    ),
    ...LANDMARKS.map((item) =>
      place(item.name, "Ponto de referência", item.lng, item.lat, 15.5, item.aliases),
    ),
  ];
  return places;
}

// --- Bus and BRT lines -----------------------------------------------------------------------

export type StaticLine = {
  line: string;
  subtitle: string;
  mode: "onibus" | "brt";
  paths: [number, number][][];
  focus: Bounds;
  doc: SearchDoc;
};

/** The doc of a bus or BRT line: its number, and its terminals as the subtitle. */
export function lineDoc(number: string, subtitle: string, mode: "onibus" | "brt") {
  const stripped = number.replace(/^0+(?=\d)/, "");
  return makeDoc(number, {
    aliases: mode === "brt" ? "linha brt" : "linha",
    rest: `${subtitle} ${mode === "brt" ? "" : "onibus"}`,
    alt: stripped === number ? null : stripped,
  });
}

/** "Jacaré - Copacabana" -> "Jacaré ↔ Copacabana". */
export const terminals = (name: string) => name.replace(/\s+-\s+/g, " ↔ ");

export type LineCatalog = {
  lines: StaticLine[];
  byNumber: Map<string, StaticLine>;
  /** Built on the first near(), then kept. */
  grid: SegmentGrid | null;
};

const lineCatalogs = new WeakMap<BusLinePath[], LineCatalog>();
let lineCatalogBuilds = 0;
/** How many times the lines were grouped and folded: the tests check a rebuild reuses them. */
export const lineCatalogBuildCount = () => lineCatalogBuilds;

export function lineCatalog(busLines: BusLinePath[]): LineCatalog {
  const cached = lineCatalogs.get(busLines);
  if (cached) return cached;
  lineCatalogBuilds++;
  const byNumber = new Map<string, StaticLine>();
  for (const { line, path } of busLines) {
    const known = byNumber.get(line.line);
    if (known) {
      known.paths.push(path);
      continue;
    }
    const subtitle = terminals(line.name);
    byNumber.set(line.line, {
      line: line.line,
      subtitle,
      mode: line.mode,
      paths: [path],
      focus: boundsOf([]),
      doc: lineDoc(line.line, subtitle, line.mode),
    });
  }
  for (const item of byNumber.values()) item.focus = boundsOf(item.paths.flat());
  const catalog: LineCatalog = { lines: [...byNumber.values()], byNumber, grid: null };
  lineCatalogs.set(busLines, catalog);
  return catalog;
}

// --- Spatial grid for near() -----------------------------------------------------------------

const CELL_METERS = 500;

/** Every path segment, in meters, bucketed by the grid cells its box touches. */
export type SegmentGrid = {
  /** x1, y1, x2, y2 per segment. */
  segments: Float64Array;
  /** Index into LineCatalog.lines per segment. */
  owner: Int32Array;
  cells: Map<number, number[]>;
};

const cellKey = (cx: number, cy: number) => cx * 65_536 + cy;

export function segmentGrid(catalog: LineCatalog): SegmentGrid {
  if (catalog.grid) return catalog.grid;
  let count = 0;
  for (const line of catalog.lines)
    for (const path of line.paths) count += Math.max(0, path.length - 1);
  const segments = new Float64Array(count * 4);
  const owner = new Int32Array(count);
  const cells = new Map<number, number[]>();
  let s = 0;
  catalog.lines.forEach((line, index) => {
    for (const path of line.paths) {
      for (let i = 1; i < path.length; i++) {
        const x1 = path[i - 1][0] * M_PER_DEG_LNG;
        const y1 = path[i - 1][1] * M_PER_DEG_LAT;
        const x2 = path[i][0] * M_PER_DEG_LNG;
        const y2 = path[i][1] * M_PER_DEG_LAT;
        segments.set([x1, y1, x2, y2], s * 4);
        owner[s] = index;
        const cx2 = Math.floor(Math.max(x1, x2) / CELL_METERS);
        const cy2 = Math.floor(Math.max(y1, y2) / CELL_METERS);
        for (let cx = Math.floor(Math.min(x1, x2) / CELL_METERS); cx <= cx2; cx++) {
          for (let cy = Math.floor(Math.min(y1, y2) / CELL_METERS); cy <= cy2; cy++) {
            const key = cellKey(cx, cy);
            const bucket = cells.get(key);
            if (bucket) bucket.push(s);
            else cells.set(key, [s]);
          }
        }
        s++;
      }
    }
  });
  catalog.grid = { segments, owner, cells };
  return catalog.grid;
}

function segmentDistance(px: number, py: number, seg: Float64Array, at: number) {
  const x1 = seg[at];
  const y1 = seg[at + 1];
  const dx = seg[at + 2] - x1;
  const dy = seg[at + 3] - y1;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / length)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Indexes (into catalog.lines) of the lines whose path passes within radius meters. */
export function linesNear(catalog: LineCatalog, lng: number, lat: number, radius: number) {
  const grid = segmentGrid(catalog);
  const px = lng * M_PER_DEG_LNG;
  const py = lat * M_PER_DEG_LAT;
  const found = new Set<number>();
  const cx2 = Math.floor((px + radius) / CELL_METERS);
  const cy2 = Math.floor((py + radius) / CELL_METERS);
  for (let cx = Math.floor((px - radius) / CELL_METERS); cx <= cx2; cx++) {
    for (let cy = Math.floor((py - radius) / CELL_METERS); cy <= cy2; cy++) {
      for (const s of grid.cells.get(cellKey(cx, cy)) ?? []) {
        const index = grid.owner[s];
        if (found.has(index)) continue;
        if (segmentDistance(px, py, grid.segments, s * 4) <= radius) found.add(index);
      }
    }
  }
  return found;
}

export const metersBetween = (aLng: number, aLat: number, bLng: number, bLat: number) =>
  Math.hypot((aLng - bLng) * M_PER_DEG_LNG, (aLat - bLat) * M_PER_DEG_LAT);
