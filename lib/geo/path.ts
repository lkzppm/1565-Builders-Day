// Geometry of a planned path in a flat projection (meters), which is fine at city scale: where a
// point falls on it, how far along it that is, which way it heads there, and evenly spaced
// samples of it (the stored paths are simplified, so a straight street has few vertices).

export const M_PER_DEG_LAT = 111_320;
export const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((22.9 * Math.PI) / 180);

export const toX = (lng: number) => lng * M_PER_DEG_LNG;
export const toY = (lat: number) => lat * M_PER_DEG_LAT;

/** A path in meters, with the distance from its first point to each point. */
export type PathGeom = {
  points: readonly [number, number][];
  x: Float64Array;
  y: Float64Array;
  along: Float64Array;
};

export function measure(points: readonly [number, number][]): PathGeom {
  const n = points.length;
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const along = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = toX(points[i][0]);
    y[i] = toY(points[i][1]);
    if (i) along[i] = along[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  }
  return { points, x, y, along };
}

export const lengthOf = (path: PathGeom) => path.along[path.along.length - 1];

/** Where a point falls on one segment (i to i + 1): distance to it, meters along the path, the foot. */
export function projectOnSegment(path: PathGeom, i: number, px: number, py: number) {
  const x1 = path.x[i];
  const y1 = path.y[i];
  const dx = path.x[i + 1] - x1;
  const dy = path.y[i + 1] - y1;
  const span = dx * dx + dy * dy;
  const t = span ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / span)) : 0;
  const fx = x1 + t * dx;
  const fy = y1 + t * dy;
  return {
    dist: Math.hypot(px - fx, py - fy),
    along: path.along[i] + t * (path.along[i + 1] - path.along[i]),
    x: fx,
    y: fy,
    segment: i,
  };
}

export type Projection = ReturnType<typeof projectOnSegment>;

/**
 * The closest place of the path to a point. `accept` can rule segments out (a vehicle heading
 * the other way). Null for a path of one point or when every segment is ruled out.
 */
export function project(
  path: PathGeom,
  px: number,
  py: number,
  accept?: (segment: number) => boolean,
): Projection | null {
  let best: Projection | null = null;
  for (let i = 0; i + 1 < path.x.length; i++) {
    if (accept && !accept(i)) continue;
    const hit = projectOnSegment(path, i, px, py);
    if (!best || hit.dist < best.dist) best = hit;
  }
  return best;
}

/** Compass degrees (clockwise from north) of segment i. */
export function headingOf(path: PathGeom, i: number): number {
  const east = path.x[i + 1] - path.x[i];
  const north = path.y[i + 1] - path.y[i];
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}

/** The smaller angle between two compass headings, 0 to 180. */
export function angleBetween(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/** The point `meters` along the path, clamped to its ends, and the segment it is on. */
export function pointAt(path: PathGeom, meters: number) {
  const { x, y, along } = path;
  const last = along.length - 1;
  if (last <= 0 || meters <= 0) return { x: x[0], y: y[0], segment: 0 };
  if (meters >= along[last]) return { x: x[last], y: y[last], segment: last - 1 };
  let low = 0;
  let high = last;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (along[mid] <= meters) low = mid;
    else high = mid;
  }
  const t = (meters - along[low]) / (along[high] - along[low] || 1);
  return { x: x[low] + (x[high] - x[low]) * t, y: y[low] + (y[high] - y[low]) * t, segment: low };
}

export const toLngLat = (x: number, y: number): [number, number] => [
  x / M_PER_DEG_LNG,
  y / M_PER_DEG_LAT,
];

/** The stretch between two places along the path, as [lng, lat] in travel order. */
export function slice(path: PathGeom, from: number, to: number): [number, number][] {
  const start = pointAt(path, from);
  const end = pointAt(path, to);
  const out: [number, number][] = [toLngLat(start.x, start.y)];
  for (let i = start.segment + 1; i <= end.segment; i++) out.push([...path.points[i]]);
  out.push(toLngLat(end.x, end.y));
  return out;
}

/** Points every `step` meters from the start, the last one at the end. */
export function resample(path: PathGeom, step: number) {
  const total = lengthOf(path);
  const count = Math.max(2, Math.ceil(total / step) + 1);
  const x = new Float64Array(count);
  const y = new Float64Array(count);
  const along = new Float64Array(count);
  for (let k = 0; k < count; k++) {
    const meters = Math.min(total, k * step);
    const point = pointAt(path, meters);
    x[k] = point.x;
    y[k] = point.y;
    along[k] = meters;
  }
  return { x, y, along };
}
