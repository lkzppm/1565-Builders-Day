import type { SwarmLevel } from "@/lib/swarm/types";
import { bounds, cylinder, lathe, type MapMesh, merge, roundedBox, transform } from "./mesh-kit";

// One character for every rank of the agent tree: a short antenna, a rounded head with two round
// eyes, floating over a wide dome. Rank reads from the size the layer gives each level (and from
// where it floats), so the silhouette stays the same and the swarm reads as one crew.
//
// Proportions come from a flat front-view glyph, in units of the model's height: dome 0.45 tall
// and 0.90 wide with rounded bottom corners, a 0.04 gap, head 0.40 tall and 0.565 wide, antenna
// 0.11 above the head. Depths (dome 0.6, head 0.4) are chosen so the figure still has a body when
// the camera looks down at 45 to 60 degrees.
//
// Shades follow the mesh kit: the head and antenna are 1 and take the agent's rank color in full,
// the dome is a step darker so head and body stay two parts when they overlap on screen, and the
// eyes stay dark at 0.1 whatever the tint. Dark eyes on a tinted head keep the whole figure the
// rank color, which is what has to read at 10 px; a dark face plate would turn the head black
// from the front. On the dark blues of the upper ranks dark eyes vanish, so the layer draws
// characterEyes() over them in white.

const HEAD = 1;
const DOME = 0.78;
const EYE = 0.1;

const DOME_HEIGHT = 0.452;
const DOME_CORNER = 0.113;
const GAP = 0.04;
const HEAD_SIZE = [0.565, 0.4, 0.395] as const;
const HEAD_CORNER = 0.11;
const ANTENNA_RISE = 0.113;
const ANTENNA_RADIUS = 0.055;
const EYE_RADIUS = 0.048;
const EYE_SPREAD = 0.0925;

/** The dome: flat base, rounded bottom corners, then a half ellipse up to the crown. */
function dome(): MapMesh {
  const radius = 0.45;
  const base = 1 - DOME_CORNER / radius;
  const profile: [number, number][] = [
    [base, 0],
    [base + (1 - base) * Math.SQRT1_2, DOME_CORNER * (1 - Math.SQRT1_2)],
    [1, DOME_CORNER],
  ];
  const rise = DOME_HEIGHT - DOME_CORNER;
  for (const degrees of [30, 55, 75]) {
    const angle = (degrees * Math.PI) / 180;
    profile.push([Math.cos(angle), DOME_CORNER + Math.sin(angle) * rise]);
  }
  profile.push([0, DOME_HEIGHT]);
  return lathe(profile, { radii: [radius, 0.3], segments: 14, shade: DOME });
}

/** A capsule standing on the head, its foot sunk into it, its top fully round. */
function antenna(top: number): MapMesh {
  const r = ANTENNA_RADIUS;
  const shoulder = top + ANTENNA_RISE - r;
  return lathe(
    [
      [1, top - 0.04],
      [1, shoulder],
      [Math.SQRT1_2, shoulder + r * Math.SQRT1_2],
      [0, top + ANTENNA_RISE],
    ],
    { radii: [r, r], segments: 8, shade: HEAD },
  );
}

const HEAD_CENTER = DOME_HEIGHT + GAP + HEAD_SIZE[2] / 2;

/** The two eyes on the face. They stand a little out of it, so no two faces share a plane. */
function eyes(shade: number, radius = EYE_RADIUS, length = 0.03): MapMesh {
  const eye = (x: number) =>
    cylinder(radius, length, {
      axis: "y",
      segments: 8,
      at: [x, HEAD_SIZE[1] / 2, HEAD_CENTER],
      shade,
    });
  return merge(eye(EYE_SPREAD), eye(-EYE_SPREAD));
}

function character(): MapMesh {
  return merge(
    dome(),
    roundedBox(HEAD_SIZE, HEAD_CORNER, { at: [0, 0, HEAD_CENTER], shade: HEAD }),
    eyes(EYE),
    antenna(HEAD_CENTER + HEAD_SIZE[2] / 2),
  );
}

/** The scale and lift that make the character exactly one unit tall, standing on z = 0. */
function standing(): { scale: number; translate: [number, number, number] } {
  const { min, max } = bounds(character());
  const scale = 1 / (max[2] - min[2]);
  return { scale, translate: [0, 0, -min[2] * scale] };
}

function stand(mesh: MapMesh): MapMesh {
  return transform(mesh, standing());
}

const cache = new Map<SwarmLevel, MapMesh>();

/**
 * The character that stands for an agent of this level, in mesh-kit model space: one unit tall,
 * feet on z = 0, looking down +Y. Every level shares the shape; the layer scales it by rank.
 */
export function characterMesh(level: SwarmLevel): MapMesh {
  let mesh = cache.get(level);
  if (!mesh) {
    mesh = stand(character());
    cache.set(level, mesh);
  }
  return mesh;
}

let eyesCache: MapMesh | null = null;

/**
 * The character's eyes alone, placed as on characterMesh() and a touch larger, so a layer drawn
 * with the same pose covers the dark eyes. Shade 1: they take the layer's color in full.
 */
export function characterEyes(): MapMesh {
  eyesCache ??= stand(eyes(1, EYE_RADIUS * 1.1, 0.05));
  return eyesCache;
}
