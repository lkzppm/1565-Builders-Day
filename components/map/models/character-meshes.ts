import type { SwarmLevel } from "@/lib/swarm/types";
import {
  bounds,
  box,
  cylinder,
  type MapMesh,
  merge,
  sphere,
  taperedBox,
  transform,
  type Vec3,
} from "./mesh-kit";

// One small family of robots, one per rank of the agent tree. They share a face (a dark plate
// with two lit eyes, looking down +Y) so they read as one crew, and each rank adds what tells it
// apart from far away: one antenna for a vehicle's helper, a cap for a line's conductor, a visor,
// headset and two antennae for a corridor's coordinator, a crown of antennae for a region's chief.
//
// Shades follow the mesh kit: body 1 takes the instance tint (the agent's state color), the face
// plate stays dark at 0.15 whatever the tint, the eyes are 1 so they light up on the plate, and
// trims (feet, cap, ear cups) sit in between. Every detail stands out of the surface under it by
// at least 2 percent of the height, so no two faces share a plane and nothing flickers.

const BODY = 1;
const PLATE = 0.15;
const EYE = 1;
const TRIM = 0.4;

const mirrored = (at: Vec3): [Vec3, Vec3] => [at, [-at[0], at[1], at[2]]];

/** Two copies of a part, one each side of the YZ plane. */
const pair = (make: (at: Vec3) => MapMesh, at: Vec3) => merge(...mirrored(at).map(make));

/** The shared face: a dark plate on the front of the head and two lit eyes on the plate. */
function face(plate: Vec3, plateAt: Vec3, eye: Vec3, eyeSpread: number) {
  const front = plateAt[1] + plate[1] / 2;
  return merge(
    box(plate, { at: plateAt, shade: PLATE }),
    pair(
      (at) => box(eye, { at, shade: EYE }),
      [eyeSpread, front + eye[1] / 2 - 0.01, plateAt[2] + 0.01],
    ),
  );
}

/** A thin mast with a tip, leaning \`lean\` degrees outward, its foot at \`at\`. */
function antenna(
  at: Vec3,
  {
    length,
    lean = 0,
    turn = 0,
    segments = 6,
    tip,
  }: { length: number; lean?: number; turn?: number; segments?: number; tip: MapMesh },
) {
  const mast = cylinder(0.014, length, { at: [0, 0, length / 2], segments });
  const top = transform(tip, { translate: [0, 0, length] });
  return transform(merge(mast, top), { rotate: [0, lean, turn], translate: at });
}

/** Scaled and moved so the model is exactly one unit tall and stands on z = 0. */
function stand(mesh: MapMesh): MapMesh {
  const { min, max } = bounds(mesh);
  const scale = 1 / (max[2] - min[2]);
  return transform(mesh, { scale, translate: [0, 0, -min[2] * scale] });
}

/** Vehicle helper: small and round, one antenna. */
function helper(): MapMesh {
  return merge(
    pair((at) => box([0.1, 0.14, 0.06], { at, shade: TRIM }), [0.08, 0.02, 0.03]),
    sphere([0.2, 0.17, 0.2], { at: [0, 0, 0.26], shade: BODY }),
    pair(
      (at) => sphere([0.05, 0.05, 0.09], { at, segments: 6, rings: 4, shade: BODY }),
      [0.21, 0, 0.27],
    ),
    sphere(0.2, { at: [0, 0, 0.64], shade: BODY }),
    face([0.26, 0.08, 0.16], [0, 0.185, 0.65], [0.05, 0.04, 0.06], 0.06),
    antenna([0, 0, 0.82], {
      length: 0.1,
      tip: sphere(0.045, { at: [0, 0, 0.035], segments: 6, rings: 4, shade: BODY }),
    }),
  );
}

/** Line conductor: taller and slimmer, a peaked cap with a lit badge. */
function conductor(): MapMesh {
  return merge(
    pair((at) => box([0.09, 0.14, 0.05], { at, shade: TRIM }), [0.07, 0.02, 0.025]),
    pair((at) => box([0.07, 0.07, 0.2], { at, shade: BODY }), [0.07, 0, 0.15]),
    taperedBox([0.3, 0.2], [0.24, 0.16], 0.3, { at: [0, 0, 0.22], shade: BODY }),
    pair((at) => box([0.06, 0.07, 0.24], { at, shade: BODY }), [0.18, 0, 0.38]),
    sphere(0.15, { at: [0, 0, 0.66], shade: BODY }),
    face([0.2, 0.07, 0.12], [0, 0.14, 0.64], [0.04, 0.04, 0.05], 0.045),
    cylinder(0.16, 0.1, { at: [0, 0, 0.82], radiusEnd: 0.17, segments: 10, shade: TRIM }),
    box([0.26, 0.14, 0.025], { at: [0, 0.13, 0.76], shade: TRIM }),
    box([0.06, 0.04, 0.045], { at: [0, 0.17, 0.83], shade: EYE }),
  );
}

/** Corridor coordinator: broad shoulders, a visor, a headset and two antennae. */
function coordinator(): MapMesh {
  const tip = sphere(0.04, { at: [0, 0, 0.03], segments: 6, rings: 4, shade: BODY });
  return merge(
    pair((at) => box([0.12, 0.16, 0.06], { at, shade: TRIM }), [0.12, 0.02, 0.03]),
    pair((at) => box([0.1, 0.1, 0.14], { at, shade: BODY }), [0.12, 0, 0.12]),
    taperedBox([0.44, 0.26], [0.56, 0.28], 0.32, { at: [0, 0, 0.17], shade: BODY }),
    pair((at) => box([0.09, 0.1, 0.26], { at, shade: BODY }), [0.32, 0, 0.34]),
    sphere([0.2, 0.17, 0.15], { at: [0, 0, 0.64], shade: BODY }),
    face([0.32, 0.08, 0.1], [0, 0.155, 0.655], [0.06, 0.04, 0.04], 0.07),
    pair(
      (at) => cylinder(0.06, 0.06, { at, axis: "x", segments: 8, shade: TRIM }),
      [0.215, 0, 0.64],
    ),
    box([0.02, 0.12, 0.02], { at: [0.215, 0.09, 0.59], shade: TRIM }),
    antenna([0.08, 0, 0.74], { length: 0.16, lean: 18, tip }),
    antenna([-0.08, 0, 0.74], { length: 0.16, lean: -18, tip }),
  );
}

/** Regional chief: the biggest presence, a lit chest panel and a crown of antennae. */
function chief(): MapMesh {
  const jewel = sphere(0.035, { at: [0, 0, 0.02], segments: 4, rings: 2, shade: EYE });
  const crown: MapMesh[] = [];
  for (let i = 0; i < 5; i++) {
    // Five masts around the top of the head, the middle one straight ahead of the face.
    const angle = (90 + (i - 2) * 50) * (Math.PI / 180);
    const at: Vec3 = [Math.cos(angle) * 0.1, Math.sin(angle) * 0.09, 0.8];
    crown.push(
      antenna(at, {
        length: 0.12,
        lean: 22,
        turn: (angle * 180) / Math.PI,
        segments: 4,
        tip: jewel,
      }),
    );
  }
  return merge(
    pair((at) => box([0.14, 0.18, 0.07], { at, shade: TRIM }), [0.13, 0.02, 0.035]),
    sphere([0.3, 0.25, 0.27], { at: [0, 0, 0.33], shade: BODY }),
    box([0.2, 0.08, 0.1], { at: [0, 0.24, 0.36], shade: PLATE }),
    box([0.08, 0.04, 0.04], { at: [0, 0.29, 0.36], shade: EYE }),
    pair((at) => box([0.08, 0.1, 0.22], { at, shade: BODY }), [0.32, 0, 0.33]),
    sphere([0.2, 0.18, 0.15], { at: [0, 0, 0.7], shade: BODY }),
    face([0.28, 0.08, 0.12], [0, 0.165, 0.7], [0.05, 0.04, 0.05], 0.065),
    cylinder(0.14, 0.04, { at: [0, 0, 0.82], segments: 10, shade: TRIM }),
    ...crown,
  );
}

const BUILD: Record<SwarmLevel, () => MapMesh> = {
  veiculo: helper,
  linha: conductor,
  rota: coordinator,
  regional: chief,
};

const cache = new Map<SwarmLevel, MapMesh>();

/**
 * The character that stands for an agent of this level, in mesh-kit model space: one unit tall,
 * feet on z = 0, looking down +Y. The layer scales it.
 */
export function characterMesh(level: SwarmLevel): MapMesh {
  let mesh = cache.get(level);
  if (!mesh) {
    mesh = stand(BUILD[level]());
    cache.set(level, mesh);
  }
  return mesh;
}
