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
// Shades follow the mesh kit: the head and antenna are 1 and take the agent's state color in full,
// the dome is a step darker so head and body stay two parts when they overlap on screen, and the
// eyes stay dark at 0.1 whatever the tint. Dark eyes on a tinted head keep the whole figure the
// state color, which is what has to read at 10 px; a dark face plate would turn the head black
// from the front.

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

function character(): MapMesh {
  const [, depth, height] = HEAD_SIZE;
  const headCenter = DOME_HEIGHT + GAP + height / 2;
  const front = depth / 2;
  // The eyes stand a little out of the face, so no two faces share a plane and nothing flickers.
  const eye = (x: number) =>
    cylinder(EYE_RADIUS, 0.03, {
      axis: "y",
      segments: 8,
      at: [x, front, headCenter],
      shade: EYE,
    });
  return merge(
    dome(),
    roundedBox(HEAD_SIZE, HEAD_CORNER, { at: [0, 0, headCenter], shade: HEAD }),
    eye(EYE_SPREAD),
    eye(-EYE_SPREAD),
    antenna(headCenter + height / 2),
  );
}

/** Scaled and moved so the model is exactly one unit tall and stands on z = 0. */
function stand(mesh: MapMesh): MapMesh {
  const { min, max } = bounds(mesh);
  const scale = 1 / (max[2] - min[2]);
  return transform(mesh, { scale, translate: [0, 0, -min[2] * scale] });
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
