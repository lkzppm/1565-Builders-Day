// Turns SMTR's static GTFS into public/data/bus-lines.json: the path of every bus and BRT line,
// for the map to draw. Monthly data, so the result is committed instead of fetched at runtime:
//   curl -L -o gtfs.zip https://dados.mobilidade.rio/gtfs/schedule
//   unzip gtfs.zip routes.txt trips.txt shapes.txt -d gtfs
//   node scripts/build-bus-lines.mjs gtfs
// Per route and direction it keeps the shape most trips run on, simplifies it to TOLERANCE_M and
// writes it as integers: the first point times 1e5, then the difference to each next point.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const TOLERANCE_M = 18;
const dir = process.argv[2];

function rows(name) {
  const [header, ...lines] = readFileSync(join(dir, name), "utf8").trim().split(/\r?\n/);
  const columns = header.split(",");
  // None of the columns read here holds a quoted comma.
  return lines.map((line) => {
    const cells = line.split(",");
    return Object.fromEntries(columns.map((column, i) => [column, cells[i]]));
  });
}

// route_type in this feed: 700 bus, 702 BRT, 200 coach-like services run as buses.
const routes = new Map(
  rows("routes.txt").map((route) => [
    route.route_id,
    {
      line: route.route_short_name,
      name: route.route_long_name,
      mode: route.route_type === "702" ? "brt" : "onibus",
    },
  ]),
);

// route + direction -> shape -> how many trips use it
const usage = new Map();
for (const trip of rows("trips.txt")) {
  if (!trip.shape_id || !routes.has(trip.route_id)) continue;
  const key = trip.route_id + "|" + trip.direction_id;
  const shapes = usage.get(key) ?? new Map();
  shapes.set(trip.shape_id, (shapes.get(trip.shape_id) ?? 0) + 1);
  usage.set(key, shapes);
}
const wanted = new Map(); // shape -> route id
for (const [key, shapes] of usage) {
  const [best] = [...shapes].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  wanted.set(best, key.split("|")[0]);
}

const points = new Map(); // shape -> [[seq, lng, lat]]
for (const point of rows("shapes.txt")) {
  if (!wanted.has(point.shape_id)) continue;
  const list = points.get(point.shape_id) ?? [];
  list.push([
    Number(point.shape_pt_sequence),
    Number(point.shape_pt_lon),
    Number(point.shape_pt_lat),
  ]);
  points.set(point.shape_id, list);
}

const M_LAT = 111_320;
const M_LNG = M_LAT * Math.cos((22.9 * Math.PI) / 180);

/** Douglas-Peucker on a flat-earth projection, which is fine at city scale. */
function simplify(path) {
  const keep = new Uint8Array(path.length);
  keep[0] = keep[path.length - 1] = 1;
  const stack = [[0, path.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const ax = path[a][0] * M_LNG;
    const ay = path[a][1] * M_LAT;
    const dx = path[b][0] * M_LNG - ax;
    const dy = path[b][1] * M_LAT - ay;
    const length = Math.hypot(dx, dy) || 1;
    let worst = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = path[i][0] * M_LNG - ax;
      const py = path[i][1] * M_LAT - ay;
      const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (length * length)));
      const distance = Math.hypot(px - t * dx, py - t * dy);
      if (distance > worst) {
        worst = distance;
        at = i;
      }
    }
    if (worst > TOLERANCE_M) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return path.filter((_, i) => keep[i]);
}

function encode(path) {
  const out = [];
  let lastX = 0;
  let lastY = 0;
  for (const [lng, lat] of path) {
    const x = Math.round(lng * 1e5);
    const y = Math.round(lat * 1e5);
    out.push(x - lastX, y - lastY);
    lastX = x;
    lastY = y;
  }
  return out;
}

const byLine = new Map();
let kept = 0;
for (const [shape, routeId] of [...wanted].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const list = points.get(shape);
  if (!list || list.length < 2) continue;
  const route = routes.get(routeId);
  const path = simplify(list.sort((a, b) => a[0] - b[0]).map(([, lng, lat]) => [lng, lat]));
  kept += path.length;
  const entry = byLine.get(route.line) ?? {
    line: route.line,
    name: route.name,
    mode: route.mode,
    paths: [],
  };
  entry.paths.push(encode(path));
  byLine.set(route.line, entry);
}

const lines = [...byLine.values()].sort((a, b) =>
  a.line.localeCompare(b.line, "pt-BR", { numeric: true }),
);
mkdirSync("public/data", { recursive: true });
writeFileSync(
  "public/data/bus-lines.json",
  JSON.stringify({
    source: "SMTR GTFS (dados.mobilidade.rio/gtfs/schedule)",
    toleranceM: TOLERANCE_M,
    lines,
  }) + "\n",
);
console.log(
  lines.length +
    " lines, " +
    [...byLine.values()].reduce((n, l) => n + l.paths.length, 0) +
    " paths, " +
    kept +
    " points",
);
