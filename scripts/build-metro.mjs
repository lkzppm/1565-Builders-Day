// Builds lib/traffic/metro-lines.json: the track and the stations of MetrôRio lines 1, 2 and 4,
// from OpenStreetMap (ODbL, © OpenStreetMap contributors) through the Overpass API. The track
// rarely changes, so the result is committed instead of fetched at runtime:
//   node scripts/build-metro.mjs            (queries Overpass)
//   node scripts/build-metro.mjs dump.json  (reads a saved Overpass answer instead)
// One route relation per line, in one direction; the map runs trains both ways on it.
import { readFileSync, writeFileSync } from "node:fs";

const LINES = {
  // "Metrô Rio Linha 1 (Uruguai --> General Osório)"
  L1: 285322,
  // "Metrô Linha 2: Pavuna → Botafogo"
  L2: 285324,
  // "Linha 4: Jardim Oceânico / Barra da Tijuca → General Osório / Ipanema"
  L4: 6432701,
};

// Stop nodes without a name in OSM on the day this was built, by position in the route.
const NAMES = { L2: { 1: "Engenheiro Rubens Paiva" } };

const query = `[out:json][timeout:90];relation(id:${Object.values(LINES).join(",")});out geom;node(r:"stop");out;`;

async function load() {
  if (process.argv[2]) return JSON.parse(readFileSync(process.argv[2], "utf8"));
  const response = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "User-Agent": "rioway-build-metro/1.0", Accept: "application/json" },
    body: new URLSearchParams({ data: query }),
  });
  if (!response.ok) throw new Error(`Overpass answered ${response.status}`);
  return response.json();
}

const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((22.9 * Math.PI) / 180);
const meters = (a, b) => Math.hypot((a[0] - b[0]) * M_PER_DEG_LNG, (a[1] - b[1]) * M_PER_DEG_LAT);

// Ways come in route order, each drawn whichever way its author drew it: flip each one so it
// starts where the track so far ends.
function stitch(ways) {
  const path = [];
  for (const way of ways) {
    const points = way.geometry.map((p) => [p.lon, p.lat]);
    if (path.length === 0) {
      path.push(...points);
      continue;
    }
    const end = path[path.length - 1];
    if (meters(points.at(-1), end) < meters(points[0], end)) points.reverse();
    // The first way may itself be backwards: only the second way can tell.
    if (
      path.length === ways[0].geometry.length &&
      meters(points[0], path[0]) < meters(points[0], end)
    ) {
      path.reverse();
    }
    path.push(...points.slice(meters(points[0], path[path.length - 1]) < 1 ? 1 : 0));
  }
  return path;
}

// Douglas-Peucker in local meters: drops the points a train would not notice.
function simplify(points, tolerance = 3) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let worst = 0;
    let at = -1;
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(points[i], points[first], points[last]);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (worst > tolerance) {
      keep[at] = 1;
      stack.push([first, at], [at, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function distanceToSegment(p, a, b) {
  const ax = (p[0] - a[0]) * M_PER_DEG_LNG;
  const ay = (p[1] - a[1]) * M_PER_DEG_LAT;
  const bx = (b[0] - a[0]) * M_PER_DEG_LNG;
  const by = (b[1] - a[1]) * M_PER_DEG_LAT;
  const length = bx * bx + by * by;
  const t = length ? Math.max(0, Math.min(1, (ax * bx + ay * by) / length)) : 0;
  return Math.hypot(ax - t * bx, ay - t * by);
}

/** Meters along the path of the point on it nearest to p. */
function project(path, p) {
  let best = Number.POSITIVE_INFINITY;
  let along = 0;
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const length = meters(a, b);
    const ax = (p[0] - a[0]) * M_PER_DEG_LNG;
    const ay = (p[1] - a[1]) * M_PER_DEG_LAT;
    const bx = (b[0] - a[0]) * M_PER_DEG_LNG;
    const by = (b[1] - a[1]) * M_PER_DEG_LAT;
    const t = length ? Math.max(0, Math.min(1, (ax * bx + ay * by) / (length * length))) : 0;
    const d = Math.hypot(ax - t * bx, ay - t * by);
    if (d < best) {
      best = d;
      along = walked + t * length;
    }
    walked += length;
  }
  return Math.round(along);
}

const answer = await load();
const relations = new Map(
  answer.elements.filter((e) => e.type === "relation").map((e) => [e.id, e]),
);
const nodes = new Map(answer.elements.filter((e) => e.type === "node").map((e) => [e.id, e]));
const out = {};
for (const [line, id] of Object.entries(LINES)) {
  const relation = relations.get(id);
  if (!relation) throw new Error(`relation ${id} (${line}) missing from the answer`);
  const ways = relation.members.filter((m) => m.type === "way" && m.role === "" && m.geometry);
  const path = simplify(stitch(ways)).map(([lng, lat]) => [+lng.toFixed(5), +lat.toFixed(5)]);
  const stations = relation.members
    .filter((m) => m.type === "node" && m.role.startsWith("stop"))
    .map((m, i) => {
      const tagged = nodes.get(m.ref)?.tags?.name ?? NAMES[line]?.[i] ?? "?";
      // Platform names carry the direction ("Cardeal Arcoverde - Sentido Gen. Osório"): drop it.
      const name = tagged.replace(/ - Sentido .*$/, "");
      return [name, project(path, [m.lon, m.lat])];
    });
  out[line] = { path, stations };
  const length = path.slice(1).reduce((sum, p, i) => sum + meters(path[i], p), 0);
  console.log(
    `${line}: ${path.length} points, ${(length / 1000).toFixed(1)} km, ${stations.length} stations`,
  );
}
writeFileSync("lib/traffic/metro-lines.json", `${JSON.stringify(out)}\n`);
