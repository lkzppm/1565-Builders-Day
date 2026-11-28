// The path of every bus and BRT line, from SMTR's static GTFS (scripts/build-bus-lines.mjs writes
// public/data/bus-lines.json). It is planned geometry, not live data: where a line is meant to
// run, drawn under the vehicles that are actually on it.

export type BusLine = {
  /** The number people know the line by, the same string as `Vehicle.line`. */
  line: string;
  /** Its terminals. */
  name: string;
  mode: "onibus" | "brt";
  /** One path per direction, as [lng, lat] points. */
  paths: [number, number][][];
};

/** One drawn path: a direction of a line. */
export type BusLinePath = { line: BusLine; path: [number, number][] };

/** The file as written: `mode` is "onibus" or "brt", each path a list of integers. */
type Stored = { lines: { line: string; name: string; mode: string; paths: number[][] }[] };

/**
 * A stored path back to points. It is stored as integers: the first point times 1e5, then the
 * difference to each next point, lng before lat.
 */
export function decodePath(stored: readonly number[]): [number, number][] {
  const path: [number, number][] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i + 1 < stored.length; i += 2) {
    x += stored[i];
    y += stored[i + 1];
    path.push([x / 1e5, y / 1e5]);
  }
  return path;
}

export function decodeBusLines(stored: Stored): BusLinePath[] {
  return stored.lines.flatMap((item) => {
    const line: BusLine = {
      line: item.line,
      name: item.name,
      mode: item.mode === "brt" ? "brt" : "onibus",
      paths: item.paths.map(decodePath),
    };
    return line.paths.map((path) => ({ line, path }));
  });
}

let loading: Promise<BusLinePath[]> | null = null;

/** Fetched once per session, on the first map that asks. A failed fetch can be tried again. */
export function loadBusLines(): Promise<BusLinePath[]> {
  loading ??= fetch("/data/bus-lines.json")
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json() as Promise<Stored>;
    })
    .then(decodeBusLines)
    .catch((error) => {
      loading = null;
      throw error;
    });
  return loading;
}
