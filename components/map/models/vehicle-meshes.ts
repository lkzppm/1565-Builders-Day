import type { VehicleMode } from "@/lib/traffic/types";
import {
  box,
  cylinder,
  type MapMesh,
  merge,
  type Shade,
  taperedBox,
  transform,
  type Vec3,
} from "./mesh-kit";

/**
 * Real sizes in meters, [width, length, height]. The metro mesh is ONE car: a train is several
 * cars placed along the track by the map.
 */
export const VEHICLE_SIZE: Record<VehicleMode, readonly [number, number, number]> = {
  onibus: [2.6, 12, 3.2],
  brt: [2.6, 23, 3.3],
  metro: [3.1, 22, 3.7],
};

// Albedo of each part. The map multiplies it by the vehicle's tint, so body panels near 1 take
// the tint and glass, tires and trim stay dark whatever it is. Tail lights lean red: under any
// tint they come out warmer and darker than the body around them.
const SHADE = {
  body: 0.95,
  roof: 0.8,
  roofUnit: 0.62,
  glass: 0.15,
  door: 0.32,
  trim: 0.3,
  tire: 0.08,
  hub: 0.5,
  sign: 0.12,
  signText: [1, 0.78, 0.25],
  headlight: 1,
  taillight: [1, 0.3, 0.22],
  arch: 0.1,
  bellows: 0.2,
  metroBody: 0.8,
  stripe: 1,
  bogie: 0.14,
} as const satisfies Record<string, Shade>;

/** A box given by its two opposite corners, easier to line up than a center and a size. */
function span(min: Vec3, max: Vec3, shade: Shade): MapMesh {
  return box([max[0] - min[0], max[1] - min[1], max[2] - min[2]], {
    at: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    shade,
  });
}

/** The part and its copy on the other side of the vehicle (x mirrored). */
const bothSides = (part: MapMesh) => merge(part, transform(part, { scale: [-1, 1, 1] }));

// Eight segments put a vertex straight down, so a wheel touches z = 0 exactly.
const WHEEL_SEGMENTS = 8;

/** Two road wheels on one axle, tires standing on the ground, hub caps sticking out of them. */
function roadAxle(y: number, outer: number, radius = 0.5): MapMesh {
  const width = 0.3;
  const tire = cylinder(radius, width, {
    axis: "x",
    segments: WHEEL_SEGMENTS,
    at: [outer - width / 2, y, radius],
    shade: SHADE.tire,
  });
  const hub = cylinder(radius * 0.42, 0.06, {
    axis: "x",
    segments: 6,
    at: [outer, y, radius],
    shade: SHADE.hub,
  });
  return bothSides(merge(tire, hub));
}

type BusSection = {
  /** Rear and front ends of this body, y in meters. */
  from: number;
  to: number;
  /** Underside and top of the body (the roof plate and roof units go above it). */
  bottom: number;
  top: number;
  /** Bottom and top of the side window band. */
  glass: readonly [number, number];
  /** Driver's end: windshield, destination sign, headlights, front bumper. */
  nose?: boolean;
  /** Back end: rear window, tail lights, rear bumper. */
  tail?: boolean;
  /** Door centers along y, and the side they open on: 1 is right (+x), -1 left. */
  doors: readonly number[];
  doorSide: 1 | -1;
  /** Air-conditioning units on the roof: center y and length. */
  roofUnits: readonly (readonly [number, number])[];
  axles: readonly number[];
};

// Half the width of a bus body. The window band, the tires and the doors stand 3 to 6 cm proud of
// it, so no two faces share a plane and nothing flickers at a distance.
const BUS_HALF = 1.25;

/** One rigid bus body: the whole city bus, or one of the two halves of an articulated BRT. */
function busSection(spec: BusSection): MapMesh {
  const { from, to, bottom, top, glass, nose, tail } = spec;
  const half = BUS_HALF;
  // With a nose, the boxy body stops short of the front and the windshield block takes over.
  const cab = nose ? to - 0.4 : to;
  const back = tail ? from + 0.05 : from;
  const length = cab - back;
  const middle = (cab + back) / 2;
  const parts: MapMesh[] = [
    span([-half, back, bottom], [half, cab, top], SHADE.body),
    // A beveled roof plate, a step darker than the sides.
    taperedBox([half * 2 - 0.04, length - 0.1], [half * 2 - 0.4, length - 0.4], 0.08, {
      at: [0, middle, top - 0.04],
      shade: SHADE.roof,
    }),
    span(
      [-half + 0.15, back + 0.5, bottom - 0.1],
      [half - 0.15, cab - 0.5, bottom + 0.1],
      SHADE.trim,
    ),
    span(
      [-half - 0.03, back + (tail ? 0.3 : 0.25), glass[0]],
      [half + 0.03, nose ? cab + 0.01 : cab - 0.25, glass[1]],
      SHADE.glass,
    ),
  ];

  for (const center of spec.doors) {
    const door = span(
      [half - 0.05, center - 0.6, bottom + 0.04],
      [half + 0.06, center + 0.6, glass[1] + 0.05],
      SHADE.door,
    );
    parts.push(spec.doorSide === 1 ? door : transform(door, { scale: [-1, 1, 1] }));
  }

  for (const [y, unitLength] of spec.roofUnits) {
    parts.push(
      taperedBox([1.7, unitLength], [1.35, unitLength - 0.35], 0.22, {
        at: [0, y, top + 0.03],
        shade: SHADE.roofUnit,
      }),
    );
  }

  for (const y of spec.axles) {
    // A dark wheel well across the body, so the tire reads against it and not against paint.
    parts.push(
      span([-half - 0.03, y - 0.66, bottom - 0.06], [half + 0.03, y + 0.66, 1.12], SHADE.arch),
      roadAxle(y, half + 0.06),
    );
  }

  if (nose) {
    const face = to - 0.05;
    const signBottom = top - 0.32;
    parts.push(
      // Lower front panel, then a windshield that leans back 18 cm toward the sign.
      span([-half, cab, bottom], [half, face, glass[0] - 0.15], SHADE.body),
      taperedBox(
        [half * 2 - 0.04, face - cab],
        [half * 2 - 0.04, face - cab - 0.18],
        signBottom - glass[0] + 0.15,
        {
          at: [0, (face + cab) / 2, glass[0] - 0.15],
          topShift: [0, -0.09],
          shade: SHADE.glass,
        },
      ),
      span([-half + 0.1, cab - 0.05, signBottom], [half - 0.1, face - 0.2, top - 0.02], SHADE.sign),
      span([-0.8, face - 0.25, signBottom + 0.07], [0.8, face - 0.17, top - 0.09], SHADE.signText),
      span([-half + 0.02, face - 0.08, bottom - 0.04], [half - 0.02, to, bottom + 0.3], SHADE.trim),
      bothSides(
        span(
          [half - 0.5, face - 0.08, bottom + 0.4],
          [half - 0.12, face + 0.03, bottom + 0.6],
          SHADE.headlight,
        ),
      ),
    );
  }

  if (tail) {
    parts.push(
      span(
        [-half + 0.02, from, bottom - 0.04],
        [half - 0.02, back + 0.08, bottom + 0.3],
        SHADE.trim,
      ),
      span(
        [-half + 0.35, back - 0.03, glass[0] + 0.45],
        [half - 0.35, back + 0.05, glass[1]],
        SHADE.glass,
      ),
      bothSides(
        span(
          [half - 0.3, back - 0.03, bottom + 0.4],
          [half - 0.07, back + 0.05, bottom + 1.35],
          SHADE.taillight,
        ),
      ),
    );
  }

  return merge(...parts);
}

// A 12 m two-axle city bus: windshield and sign ahead of the front axle, the boarding door beside
// the driver and a second one between the axles, both on the right (traffic keeps right in Brazil).
function cityBus(): MapMesh {
  return busSection({
    from: -6,
    to: 6,
    bottom: 0.32,
    top: 2.95,
    glass: [1.3, 2.45],
    nose: true,
    tail: true,
    doors: [4.7, -0.1],
    doorSide: 1,
    roofUnits: [[1.6, 3]],
    axles: [3.4, -2.6],
  });
}

// A 23 m articulated BRT: a long front body and a short trailer joined by a dark bellows, three
// axles. Rio's BRT stations stand in the median, so its high-floor doors open on the LEFT.
function brtBus(): MapMesh {
  const body = { bottom: 0.35, top: 3.05, glass: [1.45, 2.62], doorSide: -1 } as const;
  const front = busSection({
    ...body,
    from: -1.2,
    to: 11.5,
    nose: true,
    doors: [6.7, 4.3],
    roofUnits: [[5.6, 3.2]],
    axles: [8.75, 2.2],
  });
  const trailer = busSection({
    ...body,
    from: -11.5,
    to: -2,
    tail: true,
    doors: [-4.3, -9.7],
    roofUnits: [[-6.4, 2.6]],
    axles: [-7.6],
  });
  const bellows = merge(
    span([-BUS_HALF + 0.12, -2.05, 0.55], [BUS_HALF - 0.12, -1.15, 2.9], SHADE.bellows),
    // A ring in the middle of the bellows, so it reads as folds and not as a hole.
    span([-BUS_HALF + 0.06, -1.68, 0.5], [BUS_HALF - 0.06, -1.52, 2.96], SHADE.trim),
  );
  return merge(front, bellows, trailer);
}

// One 22 m metro car with flat ends, the same seen from either one, since the map chains cars
// into a train and runs it both ways. Power comes from a third rail, so the roof carries only
// air-conditioning units.
function metroCar(): MapMesh {
  const half = 1.5;
  // The end wall, the cab window 3 cm proud of it and the gangway 3 cm proud of that, at 11 m.
  const end = 10.94;
  const bottom = 1;
  const top = 3.45;
  const parts: MapMesh[] = [
    span([-half, -end, bottom], [half, end, top], SHADE.metroBody),
    taperedBox([half * 2 - 0.04, end * 2 - 0.1], [2.3, end * 2 - 0.4], 0.16, {
      at: [0, 0, top - 0.03],
      shade: SHADE.roof,
    }),
    span([-half - 0.03, -10.4, 1.95], [half + 0.03, 10.4, 2.95], SHADE.glass),
    span([-half - 0.03, -10.7, 1.62], [half + 0.03, 10.7, 1.8], SHADE.stripe),
    span([-1.2, -5.6, 0.62], [1.2, 5.6, bottom + 0.04], SHADE.trim),
  ];
  for (const y of [-7.6, -2.5, 2.5, 7.6]) {
    parts.push(
      bothSides(
        span([half - 0.05, y - 0.7, bottom + 0.03], [half + 0.06, y + 0.7, 3.05], SHADE.door),
      ),
    );
  }
  for (const sign of [1, -1]) {
    const unit = taperedBox([1.6, 3.2], [1.3, 2.9], 0.13, {
      at: [0, sign * 6.6, top + 0.12],
      shade: SHADE.roofUnit,
    });
    // Each end: a dark cab window across the face and the gangway that couples to the next car.
    const face = merge(
      span([-1.32, end - 0.02, 1.95], [1.32, end + 0.03, 2.95], SHADE.glass),
      span([-0.95, end - 0.05, bottom + 0.05], [0.95, 11, 3.15], SHADE.bellows),
    );
    // A bogie: a dark frame and two wheelsets standing on the rails.
    const bogie = merge(
      span([-1.2, 6.1, 0.42], [1.2, 9.1, bottom + 0.04], SHADE.bogie),
      ...[6.5, 8.7].map((y) =>
        cylinder(0.42, 1.7, {
          axis: "x",
          segments: WHEEL_SEGMENTS,
          at: [0, y, 0.42],
          shade: SHADE.tire,
        }),
      ),
    );
    const flip = (part: MapMesh) => (sign === 1 ? part : transform(part, { scale: [1, -1, 1] }));
    parts.push(unit, flip(face), flip(bogie));
  }
  return merge(...parts);
}

const BUILD: Record<VehicleMode, () => MapMesh> = {
  onibus: cityBus,
  brt: brtBus,
  metro: metroCar,
};

const cache = new Map<VehicleMode, MapMesh>();

/** The mesh of one vehicle, in mesh-kit model space (forward is +Y, wheels on z = 0). */
export function vehicleMesh(mode: VehicleMode): MapMesh {
  let mesh = cache.get(mode);
  if (!mesh) {
    mesh = BUILD[mode]();
    cache.set(mode, mesh);
  }
  return mesh;
}
