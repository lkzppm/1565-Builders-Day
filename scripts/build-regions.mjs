// Builds lib/traffic/regions.json: the five operational regions RioWay's regional agents use
// (lib/swarm/build-swarm.ts, mirrored from engine/regional/regions.ts), cut out of the outline of
// the municipality of Rio de Janeiro from OpenStreetMap (ODbL, © OpenStreetMap contributors)
// through Nominatim. The split is the agents' rule, straight cuts at a few longitudes and
// latitudes, not the city's official boundaries. Run once, the result is committed:
//   node scripts/build-regions.mjs            (one Nominatim request)
//   node scripts/build-regions.mjs dump.json  (reads a saved Nominatim answer instead)
// If the outline cannot be fetched, the bounding box of the planned bus network stands in for it,
// and the file's "note" says so.
import { readFileSync, writeFileSync } from "node:fs";

// Same rule and same order as regionOf in lib/swarm/build-swarm.ts: the first match wins. The
// regions test checks every piece written here against the real regionOf.
function regionOf(lat, lng) {
  if (lng < -43.52) return "zona-oeste";
  if (lng < -43.29 && lat < -22.905) return "barra-jacarepagua";
  if (lng < -43.4) return "zona-oeste";
  if ((lat < -22.925 && lng > -43.2) || (lat < -22.945 && lng >= -43.29)) return "zona-sul";
  if (lng >= -43.215 && lat >= -22.925 && lat <= -22.885) return "centro";
  return "zona-norte";
}
const LNG_CUTS = [-43.52, -43.4, -43.29, -43.215, -43.2];
const LAT_CUTS = [-22.945, -22.925, -22.905, -22.885];

const REGIONS = [
  { id: "centro", name: "Centro", anchor: [-43.183, -22.903] },
  { id: "zona-sul", name: "Zona Sul", anchor: [-43.19, -22.958] },
  { id: "zona-norte", name: "Zona Norte", anchor: [-43.29, -22.872] },
  { id: "barra-jacarepagua", name: "Barra/Jacarepaguá", anchor: [-43.37, -22.965] },
  { id: "zona-oeste", name: "Zona Oeste", anchor: [-43.52, -22.89] },
];

const NOMINATIM =
  "https://nominatim.openstreetmap.org/search?city=Rio+de+Janeiro&state=Rio+de+Janeiro&country=Brazil&format=geojson&polygon_geojson=1&polygon_threshold=0.001";

const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((22.9 * Math.PI) / 180);
/** Rings smaller than this are rocks and islets nobody reads on a city map (m²). */
const MIN_RING_M2 = 400_000;
/** Pieces of a region smaller than this are slivers of the cut (m²). */
const MIN_PIECE_M2 = 50_000;
const SIMPLIFY_M = 100;
/** Step the dividing lines are sampled at to find where they run over land (m). */
const SAMPLE_M = 20;

const areaM2 = (ring) => {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    sum += (ring[j][0] - ring[i][0]) * M_PER_DEG_LNG * (ring[j][1] + ring[i][1]) * M_PER_DEG_LAT;
  }
  return Math.abs(sum / 2);
};

function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = [points[a][0] * M_PER_DEG_LNG, points[a][1] * M_PER_DEG_LAT];
    const [bx, by] = [points[b][0] * M_PER_DEG_LNG, points[b][1] * M_PER_DEG_LAT];
    const length = Math.hypot(bx - ax, by - ay) || 1;
    let worst = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = points[i][0] * M_PER_DEG_LNG;
      const py = points[i][1] * M_PER_DEG_LAT;
      const d = Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length;
      if (d > worst) [worst, at] = [d, i];
    }
    if (worst > tolerance) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

// Sutherland-Hodgman against an axis-aligned rectangle (convex, so one pass per side is enough).
// A ring that leaves and re-enters the window comes back as one ring joined by zero-width seams
// along the window's edge: they have no area, so a fill does not show them.
function clip(ring, [west, south, east, north]) {
  const sides = [
    [(p) => p[0] >= west, (a, b) => cross(a, b, 0, west)],
    [(p) => p[0] <= east, (a, b) => cross(a, b, 0, east)],
    [(p) => p[1] >= south, (a, b) => cross(a, b, 1, south)],
    [(p) => p[1] <= north, (a, b) => cross(a, b, 1, north)],
  ];
  let out = ring;
  for (const [inside, at] of sides) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const current = input[i];
      const previous = input[(i + input.length - 1) % input.length];
      if (inside(current)) {
        if (!inside(previous)) out.push(at(previous, current));
        out.push(current);
      } else if (inside(previous)) {
        out.push(at(previous, current));
      }
    }
    if (!out.length) break;
  }
  return out;
}
function cross(a, b, axis, value) {
  const t = (value - a[axis]) / (b[axis] - a[axis]);
  const point = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  point[axis] = value;
  return point;
}

function insideRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

async function loadOutline() {
  try {
    const answer = process.argv[2]
      ? JSON.parse(readFileSync(process.argv[2], "utf8"))
      : await fetch(NOMINATIM, { headers: { "User-Agent": "transit-map-prototype" } }).then((r) => {
          if (!r.ok) throw new Error(`Nominatim answered ${r.status}`);
          return r.json();
        });
    // The search also finds the district of the same name; the municipality is the one wanted.
    const feature = answer.features.find(
      (f) =>
        f.properties.category === "boundary" &&
        f.properties.type === "administrative" &&
        f.properties.addresstype === "municipality",
    );
    if (!feature) throw new Error("no municipality in the answer");
    const polygons =
      feature.geometry.type === "Polygon"
        ? [feature.geometry.coordinates]
        : feature.geometry.coordinates;
    // Outer rings only: the municipality has no holes worth drawing.
    const rings = polygons
      .map((polygon) => polygon[0])
      .filter((ring) => areaM2(ring) >= MIN_RING_M2);
    return {
      rings: rings.map((ring) => {
        // A closed ring starts and ends on the same point, which Douglas-Peucker cannot measure
        // from: split it at the point farthest from the start and simplify each half.
        const open = ring.slice(0, -1);
        const far = open.reduce(
          (best, p, i) =>
            Math.hypot(p[0] - open[0][0], p[1] - open[0][1]) >
            Math.hypot(open[best][0] - open[0][0], open[best][1] - open[0][1])
              ? i
              : best,
          0,
        );
        const first = simplify(open.slice(0, far + 1), SIMPLIFY_M);
        const second = simplify([...open.slice(far), open[0]], SIMPLIFY_M);
        return [...first, ...second.slice(1, -1)];
      }),
      note:
        "Contorno do município do Rio de Janeiro: OpenStreetMap (relação " +
        feature.properties.osm_id +
        "), © colaboradores do OpenStreetMap, ODbL.",
    };
  } catch (error) {
    console.warn(`Outline not fetched (${error.message}): using the bus network's bounding box.`);
    const lines = JSON.parse(
      readFileSync(new URL("../public/data/bus-lines.json", import.meta.url), "utf8"),
    );
    let [west, south, east, north] = [180, 90, -180, -90];
    const visit = (value) => {
      if (Array.isArray(value) && typeof value[0] === "number" && value.length % 2 === 0) {
        for (let i = 0; i < value.length; i += 2) {
          west = Math.min(west, value[i]);
          east = Math.max(east, value[i]);
          south = Math.min(south, value[i + 1]);
          north = Math.max(north, value[i + 1]);
        }
      } else if (value && typeof value === "object") {
        for (const child of Object.values(value)) visit(child);
      }
    };
    visit(lines);
    return {
      rings: [
        [
          [west, south],
          [east, south],
          [east, north],
          [west, north],
        ],
      ],
      note: "Contorno provisório: o retângulo da rede planejada de ônibus (o contorno do OpenStreetMap não pôde ser baixado).",
    };
  }
}

const { rings, note } = await loadOutline();

let [west, south, east, north] = [180, 90, -180, -90];
for (const ring of rings) {
  for (const [x, y] of ring) {
    west = Math.min(west, x);
    east = Math.max(east, x);
    south = Math.min(south, y);
    north = Math.max(north, y);
  }
}
const xs = [west - 0.01, ...LNG_CUTS, east + 0.01];
const ys = [south - 0.01, ...LAT_CUTS, north + 0.01];
// The rule only compares against the cuts, so it is constant inside each cell of this grid.
const cellRegion = (i, j) => regionOf((ys[j] + ys[j + 1]) / 2, (xs[i] + xs[i + 1]) / 2);

const round = (value) => Math.round(value * 1e5) / 1e5;
const flat = (points) => points.flatMap(([x, y]) => [round(x), round(y)]);

const pieces = Object.fromEntries(REGIONS.map((region) => [region.id, []]));
for (let i = 0; i < xs.length - 1; i++) {
  for (let j = 0; j < ys.length - 1; j++) {
    for (const ring of rings) {
      const piece = clip(ring, [xs[i], ys[j], xs[i + 1], ys[j + 1]]);
      if (piece.length >= 3 && areaM2(piece) >= MIN_PIECE_M2) pieces[cellRegion(i, j)].push(piece);
    }
  }
}

const onLand = (point) => rings.some((ring) => insideRing(point, ring));
// Keeps the runs of a straight edge that lie over land, as [x0, y0, x1, y1] lines.
function landRuns(a, b) {
  const length = Math.hypot((b[0] - a[0]) * M_PER_DEG_LNG, (b[1] - a[1]) * M_PER_DEG_LAT);
  const steps = Math.max(1, Math.ceil(length / SAMPLE_M));
  const runs = [];
  let start = null;
  let last = null;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const point = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    if (onLand(point)) {
      start ??= point;
      last = point;
    } else if (start) {
      runs.push([start, last]);
      start = null;
    }
  }
  if (start) runs.push([start, last]);
  // Runs shorter than this are the cut grazing a pier or a cove (m).
  const meters = ([p, q]) =>
    Math.hypot((q[0] - p[0]) * M_PER_DEG_LNG, (q[1] - p[1]) * M_PER_DEG_LAT);
  return runs.filter((run) => meters(run) >= 100).map((run) => flat(run));
}

const borders = [];
for (let i = 1; i < xs.length - 1; i++) {
  for (let j = 0; j < ys.length - 1; j++) {
    if (cellRegion(i - 1, j) !== cellRegion(i, j))
      borders.push(...landRuns([xs[i], ys[j]], [xs[i], ys[j + 1]]));
  }
}
for (let j = 1; j < ys.length - 1; j++) {
  for (let i = 0; i < xs.length - 1; i++) {
    if (cellRegion(i, j - 1) !== cellRegion(i, j))
      borders.push(...landRuns([xs[i], ys[j]], [xs[i + 1], ys[j]]));
  }
}

// Cells cut each dividing line into short runs: join the ones that continue each other, so a
// line is drawn as one stroke.
for (let merged = true; merged; ) {
  merged = false;
  for (let a = 0; a < borders.length && !merged; a++) {
    for (let b = 0; b < borders.length && !merged; b++) {
      const [ax0, ay0, ax1, ay1] = borders[a];
      const [bx0, by0, bx1, by1] = borders[b];
      const sameAxis = (ax0 === ax1 && bx0 === bx1) || (ay0 === ay1 && by0 === by1);
      if (a !== b && sameAxis && ax1 === bx0 && ay1 === by0) {
        borders[a] = [ax0, ay0, bx1, by1];
        borders.splice(b, 1);
        merged = true;
      }
    }
  }
}

const out = {
  note:
    "Regiões operacionais do RioWay (a regra de lib/swarm/build-swarm.ts): divisão aproximada, não é o limite oficial. " +
    note,
  regions: REGIONS.map((region) => ({ ...region, pieces: pieces[region.id].map(flat) })),
  borders,
  outline: rings.map(flat),
};
const path = new URL("../lib/traffic/regions.json", import.meta.url);
writeFileSync(path, `${JSON.stringify(out)}\n`);
console.log(
  "regions.json:",
  JSON.stringify(out).length,
  "bytes;",
  REGIONS.map((r) => `${r.id} ${pieces[r.id].length}`).join(", "),
  "; borders",
  borders.length,
  "; outline rings",
  rings.length,
);
