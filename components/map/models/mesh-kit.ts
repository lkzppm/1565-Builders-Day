// Low-poly meshes for deck.gl's SimpleMeshLayer, built from primitives into plain typed arrays.
//
// Model space, the layer's own (checked against @deck.gl/mesh-layers 9.4.2, utils/matrix.js):
// meters; +X is the model's right, +Y is forward (the direction of travel, or where a character
// looks), +Z is up; the origin sits on the ground under the model's center. With
// getOrientation [0, yaw, 0] a positive yaw turns counter-clockwise seen from above, so a compass
// bearing (clockwise from north) is yaw = -bearing.
//
// Shading is flat: every triangle owns its three vertices and its normal. Vertex colors are an
// albedo that the layer multiplies by the instance color (vColor = colors * instanceColors), so a
// part shaded 1 takes the instance color in full and a part shaded 0.15 stays dark whatever the
// tint. That is how one mesh keeps dark glass and tires while its body follows a theme token.

export type Vec3 = readonly [number, number, number];
/** A gray level (0 black, 1 white) or an rgb triple, each 0 to 1. */
export type Shade = number | Vec3;

/** A triangle list without indices: 9 position floats, 9 normal floats, 9 color floats per face. */
export type MapMesh = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
};

export type Placement = {
  /** Where the primitive goes (see each primitive for which of its points lands here). */
  at?: Vec3;
  shade?: Shade;
};

const rgb = (shade: Shade = 1): Vec3 => (typeof shade === "number" ? [shade, shade, shade] : shade);

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Unit normal of a counter-clockwise triangle, or null when it has no area. */
function faceNormal(a: Vec3, b: Vec3, c: Vec3): Vec3 | null {
  const n = cross(sub(b, a), sub(c, a));
  const length = Math.hypot(n[0], n[1], n[2]);
  return length < 1e-12 ? null : [n[0] / length, n[1] / length, n[2] / length];
}

/**
 * Triangles of a convex solid. Each face is a ring of point indices in perimeter order, in either
 * direction: every triangle is wound to look away from the solid's center.
 */
function convex(points: Vec3[], faces: number[][], { at = [0, 0, 0], shade }: Placement): MapMesh {
  const center: [number, number, number] = [0, 0, 0];
  for (const point of points) {
    center[0] += point[0] / points.length;
    center[1] += point[1] / points.length;
    center[2] += point[2] / points.length;
  }
  const color = rgb(shade);
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  for (const face of faces) {
    for (let i = 1; i < face.length - 1; i++) {
      const a = points[face[0]];
      let b = points[face[i]];
      let c = points[face[i + 1]];
      let normal = faceNormal(a, b, c);
      if (!normal) continue;
      const out: Vec3 = [
        (a[0] + b[0] + c[0]) / 3 - center[0],
        (a[1] + b[1] + c[1]) / 3 - center[1],
        (a[2] + b[2] + c[2]) / 3 - center[2],
      ];
      if (dot(normal, out) < 0) {
        [b, c] = [c, b];
        normal = [-normal[0], -normal[1], -normal[2]];
      }
      for (const point of [a, b, c]) {
        positions.push(point[0] + at[0], point[1] + at[1], point[2] + at[2]);
        normals.push(normal[0], normal[1], normal[2]);
        colors.push(color[0], color[1], color[2]);
      }
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
  };
}

// Corner i of a box: bit 0 picks +x, bit 1 picks +y, bit 2 picks +z.
const BOX_FACES = [
  [0, 1, 3, 2],
  [4, 5, 7, 6],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [0, 2, 6, 4],
  [1, 3, 7, 5],
];

/** A box of [width (x), length (y), height (z)], centered on `at`. */
export function box(size: Vec3, placement: Placement = {}): MapMesh {
  const points: Vec3[] = [];
  for (let i = 0; i < 8; i++) {
    points.push([
      (i & 1 ? 0.5 : -0.5) * size[0],
      (i & 2 ? 0.5 : -0.5) * size[1],
      (i & 4 ? 0.5 : -0.5) * size[2],
    ]);
  }
  return convex(points, BOX_FACES, placement);
}

/**
 * A box whose top differs from its bottom: sloped windshields, roofs, hats, torsos. `bottom` and
 * `top` are [width (x), length (y)]; `topShift` slides the top face in x and y. Its base center
 * stands on `at`.
 */
export function taperedBox(
  bottom: readonly [number, number],
  top: readonly [number, number],
  height: number,
  { topShift = [0, 0], ...placement }: Placement & { topShift?: readonly [number, number] } = {},
): MapMesh {
  const points: Vec3[] = [];
  for (let i = 0; i < 8; i++) {
    const [w, l] = i & 4 ? top : bottom;
    const [dx, dy] = i & 4 ? topShift : [0, 0];
    points.push([(i & 1 ? 0.5 : -0.5) * w + dx, (i & 2 ? 0.5 : -0.5) * l + dy, i & 4 ? height : 0]);
  }
  return convex(points, BOX_FACES, placement);
}

/**
 * A cylinder lying along `axis`, centered on `at`. With `radiusEnd` it is a cone frustum (0 makes
 * a cone): `radius` is at the low end of the axis, `radiusEnd` at the high end.
 */
export function cylinder(
  radius: number,
  length: number,
  {
    axis = "z",
    segments = 10,
    radiusEnd = radius,
    ...placement
  }: Placement & { axis?: "x" | "y" | "z"; segments?: number; radiusEnd?: number } = {},
): MapMesh {
  const along = (u: number, v: number, t: number): Vec3 =>
    axis === "z" ? [u, v, t] : axis === "y" ? [u, t, v] : [t, u, v];
  const points: Vec3[] = [];
  for (const [r, t] of [
    [radius, -length / 2],
    [radiusEnd, length / 2],
  ]) {
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      points.push(along(Math.cos(angle) * r, Math.sin(angle) * r, t));
    }
  }
  const faces: number[][] = [];
  const low = [...Array(segments).keys()];
  const high = low.map((i) => i + segments);
  for (const i of low) {
    const j = (i + 1) % segments;
    faces.push([i, j, j + segments, i + segments]);
  }
  faces.push(low, high);
  return convex(points, faces, placement);
}

/** A faceted ball, or an ellipsoid with three radii [x, y, z], centered on `at`. */
export function sphere(
  radii: number | Vec3,
  { segments = 8, rings = 5, ...placement }: Placement & { segments?: number; rings?: number } = {},
): MapMesh {
  const [rx, ry, rz] = typeof radii === "number" ? [radii, radii, radii] : radii;
  const points: Vec3[] = [
    [0, 0, rz],
    [0, 0, -rz],
  ];
  // Ring k (1 to rings - 1) starts at point 2 + (k - 1) * segments.
  for (let k = 1; k < rings; k++) {
    const polar = (k / rings) * Math.PI;
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      points.push([
        Math.sin(polar) * Math.cos(angle) * rx,
        Math.sin(polar) * Math.sin(angle) * ry,
        Math.cos(polar) * rz,
      ]);
    }
  }
  const ring = (k: number, i: number) => 2 + (k - 1) * segments + (i % segments);
  const faces: number[][] = [];
  for (let i = 0; i < segments; i++) {
    faces.push([0, ring(1, i), ring(1, i + 1)]);
    for (let k = 1; k < rings - 1; k++) {
      faces.push([ring(k, i), ring(k, i + 1), ring(k + 1, i + 1), ring(k + 1, i)]);
    }
    faces.push([1, ring(rings - 1, i), ring(rings - 1, i + 1)]);
  }
  return convex(points, faces, placement);
}

/**
 * A solid of revolution around the z axis, stretched to an elliptical footprint: domes, capsules,
 * pills. `profile` lists [scale, z] from the bottom up; each ring is an ellipse of radii
 * [radii[0] * scale, radii[1] * scale] at height z, and a scale of 0 closes the solid at one point.
 * An open end gets a flat cap. The profile must outline a convex solid (the scale never dips and
 * rises again), since the kit winds faces from the solid's center. Its base center stands on `at`.
 */
export function lathe(
  profile: readonly (readonly [number, number])[],
  {
    radii = [1, 1],
    segments = 12,
    ...placement
  }: Placement & { radii?: readonly [number, number]; segments?: number } = {},
): MapMesh {
  const points: Vec3[] = [];
  // Ring k's points, one per segment, or a single point where the scale is 0.
  const rings: number[][] = [];
  for (const [scale, z] of profile) {
    if (scale === 0) {
      rings.push([points.length]);
      points.push([0, 0, z]);
      continue;
    }
    const ring: number[] = [];
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      ring.push(points.length);
      points.push([Math.cos(angle) * radii[0] * scale, Math.sin(angle) * radii[1] * scale, z]);
    }
    rings.push(ring);
  }
  const faces: number[][] = [];
  for (let k = 0; k < rings.length - 1; k++) {
    const [low, high] = [rings[k], rings[k + 1]];
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      if (low.length === 1) faces.push([low[0], high[i], high[j]]);
      else if (high.length === 1) faces.push([low[i], low[j], high[0]]);
      else faces.push([low[i], low[j], high[j], high[i]]);
    }
  }
  if (rings[0].length > 1) faces.push(rings[0]);
  if (rings[rings.length - 1].length > 1) faces.push(rings[rings.length - 1]);
  return convex(points, faces, placement);
}

/**
 * A box of [width (x), length (y), height (z)] with every edge rounded, centered on `at`: the
 * Minkowski sum of a smaller box and an ellipsoid. `radius` rounds the vertical edges (seen from
 * above), `radiusZ` the top and bottom ones (seen from the front or side; 0 keeps them square).
 * `segments` and `rings` are the steps of each rounded corner around and over the top.
 */
export function roundedBox(
  size: Vec3,
  radius: number,
  {
    radiusZ = radius,
    segments = 2,
    rings = 2,
    ...placement
  }: Placement & { radiusZ?: number; segments?: number; rings?: number } = {},
): MapMesh {
  const [hx, hy, hz] = [size[0] / 2 - radius, size[1] / 2 - radius, size[2] / 2 - radiusZ];
  // Each ring is [reach, z]: how far it stands out from the inner box sideways, and its height.
  const levels: [number, number][] = [];
  const steps = radiusZ > 0 ? rings : 0;
  for (let j = 0; j <= steps; j++) {
    const polar = steps ? (j / steps) * (Math.PI / 2) : Math.PI / 2;
    levels.push([Math.sin(polar), hz + Math.cos(polar) * radiusZ]);
  }
  for (let j = steps; j >= 0; j--) {
    const polar = steps ? (j / steps) * (Math.PI / 2) : Math.PI / 2;
    levels.push([Math.sin(polar), -hz - Math.cos(polar) * radiusZ]);
  }
  // Around each ring: an arc per corner, its ends repeated so the flat sides come out as quads.
  const corners: [number, number][] = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  const around = 4 * (segments + 1);
  const points: Vec3[] = [];
  for (const [reach, z] of levels) {
    corners.forEach(([sx, sy], q) => {
      for (let i = 0; i <= segments; i++) {
        const angle = ((q + i / segments) * Math.PI) / 2;
        points.push([
          sx * hx + Math.cos(angle) * radius * reach,
          sy * hy + Math.sin(angle) * radius * reach,
          z,
        ]);
      }
    });
  }
  const faces: number[][] = [];
  for (let k = 0; k < levels.length - 1; k++) {
    for (let i = 0; i < around; i++) {
      const j = (i + 1) % around;
      const [a, b] = [k * around, (k + 1) * around];
      faces.push([a + i, a + j, b + j, b + i]);
    }
  }
  const ring = (k: number) => [...Array(around).keys()].map((i) => k * around + i);
  faces.push(ring(0), ring(levels.length - 1));
  return convex(points, faces, placement);
}

export type Transform = {
  /** Applied first. A negative factor mirrors; the faces are re-wound to keep looking outward. */
  scale?: number | Vec3;
  /** Degrees about the fixed x, y and z axes, applied in that order, after the scale. */
  rotate?: Vec3;
  /** Applied last. */
  translate?: Vec3;
};

/** A moved copy. Normals are recomputed from the new triangles. */
export function transform(mesh: MapMesh, { scale = 1, rotate, translate }: Transform): MapMesh {
  const [sx, sy, sz] = typeof scale === "number" ? [scale, scale, scale] : scale;
  const [ax, ay, az] = (rotate ?? [0, 0, 0]).map((degrees) => (degrees * Math.PI) / 180);
  const [tx, ty, tz] = translate ?? [0, 0, 0];
  const positions = new Float32Array(mesh.positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    let x = mesh.positions[i] * sx;
    let y = mesh.positions[i + 1] * sy;
    let z = mesh.positions[i + 2] * sz;
    [y, z] = [y * Math.cos(ax) - z * Math.sin(ax), y * Math.sin(ax) + z * Math.cos(ax)];
    [x, z] = [x * Math.cos(ay) + z * Math.sin(ay), -x * Math.sin(ay) + z * Math.cos(ay)];
    [x, y] = [x * Math.cos(az) - y * Math.sin(az), x * Math.sin(az) + y * Math.cos(az)];
    positions[i] = x + tx;
    positions[i + 1] = y + ty;
    positions[i + 2] = z + tz;
  }
  const colors = new Float32Array(mesh.colors);
  if (sx * sy * sz < 0) {
    // A mirror turns every triangle inside out: swap two of its corners back.
    for (let i = 0; i < positions.length; i += 9) {
      for (let k = 3; k < 6; k++) {
        [positions[i + k], positions[i + k + 3]] = [positions[i + k + 3], positions[i + k]];
        [colors[i + k], colors[i + k + 3]] = [colors[i + k + 3], colors[i + k]];
      }
    }
  }
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 9) {
    const corner = (k: number): Vec3 => [
      positions[i + k * 3],
      positions[i + k * 3 + 1],
      positions[i + k * 3 + 2],
    ];
    const normal = faceNormal(corner(0), corner(1), corner(2)) ?? [0, 0, 1];
    for (let k = 0; k < 9; k += 3) normals.set(normal, i + k);
  }
  return { positions, normals, colors };
}

/** One mesh out of several parts. */
export function merge(...parts: MapMesh[]): MapMesh {
  const size = parts.reduce((sum, part) => sum + part.positions.length, 0);
  const out = {
    positions: new Float32Array(size),
    normals: new Float32Array(size),
    colors: new Float32Array(size),
  };
  let offset = 0;
  for (const part of parts) {
    out.positions.set(part.positions, offset);
    out.normals.set(part.normals, offset);
    out.colors.set(part.colors, offset);
    offset += part.positions.length;
  }
  return out;
}

/** The same shape in another shade. */
export function recolor(mesh: MapMesh, shade: Shade): MapMesh {
  const color = rgb(shade);
  const colors = new Float32Array(mesh.colors.length);
  for (let i = 0; i < colors.length; i += 3) colors.set(color, i);
  return { ...mesh, colors };
}

export function bounds(mesh: MapMesh): { min: Vec3; max: Vec3 } {
  const min = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  const max = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (let i = 0; i < mesh.positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3], mesh.positions[i]);
    max[i % 3] = Math.max(max[i % 3], mesh.positions[i]);
  }
  return { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] };
}

/**
 * Signed volume in cubic meters. A mesh made of closed, outward-wound parts has a positive volume
 * equal to the sum of its parts: the test that catches an inside-out face.
 */
export function volume(mesh: MapMesh): number {
  const p = mesh.positions;
  let six = 0;
  for (let i = 0; i < p.length; i += 9) {
    six +=
      p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) +
      p[i + 1] * (p[i + 5] * p[i + 6] - p[i + 3] * p[i + 8]) +
      p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6]);
  }
  return six / 6;
}

/** What SimpleMeshLayer takes as `mesh`. Pass `_useMeshColors: true` if the layer asks for it. */
export function toDeckMesh(mesh: MapMesh) {
  return {
    attributes: {
      positions: { size: 3, value: mesh.positions },
      normals: { size: 3, value: mesh.normals },
      colors: { size: 3, value: mesh.colors },
    },
  };
}
