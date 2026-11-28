import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  Plane,
  RepeatWrapping,
  Shape,
  SRGBColorSpace,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Palette, PaletteKey } from "./palette";

// The diorama, modelled from primitives. Units are loose meters / 2. x runs along the street, y is
// up, the camera sits on +z. The block spans x in [-HALF, HALF]; vehicles are clipped at both ends,
// so they drive in and out through the cut faces like a slice of the city.

export const HALF = 16;
/** Lane centers: +x traffic keeps right, which is the +z side here, facing the camera. */
export const NEAR_LANE = 1.2;
export const FAR_LANE = -1.2;
export const TRACK_Z = 1.9;
const STREET_TOP = 0.1;
const CURB_TOP = 0.3;
const FRONT = 4;
const BACK = -7;
const TUNNEL_FLOOR = -4;
const TUNNEL_CEILING = -1.4;
const TUNNEL_BACK = -0.6;
export const RAIL_TOP = TUNNEL_FLOOR + 0.12;
/** Where the bus stop shelter stands, on the front sidewalk. */
export const SHELTER_X = 2.6;

const CLIP = [new Plane(new Vector3(1, 0, 0), HALF), new Plane(new Vector3(-1, 0, 0), HALF)];

type Glow = { key: PaletteKey; light: number; dark: number };

/** Materials keyed by color token; `apply` recolors all of them when the theme changes. */
export class Paint {
  private cache = new Map<string, Material>();
  private appliers: ((palette: Palette) => void)[] = [];

  lambert(key: PaletteKey, options: { glow?: Glow; clip?: boolean; flat?: boolean } = {}) {
    const id = `l:${key}:${options.glow?.key ?? ""}:${options.clip ? 1 : 0}:${options.flat ? 1 : 0}`;
    const hit = this.cache.get(id);
    if (hit) return hit;
    const material = new MeshLambertMaterial({ flatShading: options.flat ?? false });
    if (options.clip) {
      material.clippingPlanes = CLIP;
      material.clipShadows = true;
    }
    const glow = options.glow;
    this.appliers.push((palette) => {
      setColor(material.color, palette[key]);
      if (glow) {
        setColor(material.emissive, palette[glow.key]);
        material.emissiveIntensity = palette.dark ? glow.dark : glow.light;
      }
    });
    this.cache.set(id, material);
    return material;
  }

  /** Unlit: lamps, lit windows. Instance colors (InstancedMesh) multiply into white. */
  basic(key: PaletteKey | null, clip = false) {
    const id = `b:${key}:${clip ? 1 : 0}`;
    const hit = this.cache.get(id);
    if (hit) return hit;
    const material = new MeshBasicMaterial();
    if (clip) material.clippingPlanes = CLIP;
    if (key) this.appliers.push((palette) => setColor(material.color, palette[key]));
    this.cache.set(id, material);
    return material;
  }

  onApply(fn: (palette: Palette) => void) {
    this.appliers.push(fn);
  }

  apply(palette: Palette) {
    for (const fn of this.appliers) fn(palette);
  }
}

export function setColor(color: Color, [r, g, b]: readonly number[]) {
  color.setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
}

// Geometries are shared: one unit box scaled per mesh.
const unitBox = new BoxGeometry(1, 1, 1);

function box(
  parent: Object3D,
  material: Material | Material[],
  [w, h, d]: [number, number, number],
  [x, y, z]: [number, number, number],
  shadow: { cast?: boolean; receive?: boolean } = { cast: true },
) {
  const mesh = new Mesh(unitBox, material);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow.cast ?? false;
  mesh.receiveShadow = shadow.receive ?? false;
  parent.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------------------------- vehicles

export type Vehicle = { group: Group; length: number; doors: Door[] };
type Door = { left: Object3D; right: Object3D; width: number };

const wheelGeometry = new CylinderGeometry(1, 1, 1, 16).rotateX(Math.PI / 2);

function wheels(
  parent: Object3D,
  paint: Paint,
  xs: number[],
  { radius, width, track }: { radius: number; width: number; track: number },
) {
  const tire = paint.lambert("tire", { clip: true });
  const hub = paint.lambert("hub", { clip: true });
  for (const x of xs) {
    for (const side of [1, -1]) {
      const wheel = new Mesh(wheelGeometry, tire);
      wheel.scale.set(radius, radius, width);
      wheel.position.set(x, radius, side * track);
      wheel.castShadow = true;
      parent.add(wheel);
      const cap = new Mesh(wheelGeometry, hub);
      cap.scale.set(radius * 0.48, radius * 0.48, width + 0.02);
      cap.position.copy(wheel.position);
      parent.add(cap);
    }
  }
}

function door(parent: Object3D, paint: Paint, x: number, y: number, h: number, z: number): Door {
  const width = 0.86;
  const side = Math.sign(z);
  box(
    parent,
    paint.lambert("cabin", { clip: true }),
    [width, h, 0.02],
    [x, y, z + side * 0.004],
    {},
  );
  const glass = paint.lambert("glass", { clip: true });
  const left = box(
    parent,
    glass,
    [width / 2 - 0.02, h - 0.04, 0.02],
    [x - width / 4, y, z + side * 0.016],
  );
  const right = box(
    parent,
    glass,
    [width / 2 - 0.02, h - 0.04, 0.02],
    [x + width / 4, y, z + side * 0.016],
  );
  return { left, right, width };
}

export function setDoors(vehicle: Vehicle, open: number) {
  for (const d of vehicle.doors) {
    const slide = (d.width / 2 - 0.06) * open;
    d.left.position.x = d.left.userData.x - slide;
    d.right.position.x = d.right.userData.x + slide;
  }
}

function rememberDoors(doors: Door[]) {
  for (const d of doors) {
    d.left.userData.x = d.left.position.x;
    d.right.userData.x = d.right.position.x;
  }
  return doors;
}

const roundedCache = new Map<string, BufferGeometry>();
function rounded(w: number, h: number, d: number, r: number) {
  const id = `${w}:${h}:${d}:${r}`;
  let g = roundedCache.get(id);
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, 3, r);
    roundedCache.set(id, g);
  }
  return g;
}

/** One rigid bus body, centered on x, front at +x, wheels on y = 0. Doors on the +z side. */
function busBody(
  parent: Object3D,
  paint: Paint,
  color: PaletteKey,
  {
    length,
    front,
    rear,
    doorsAt,
  }: { length: number; front: boolean; rear: boolean; doorsAt: number[] },
) {
  const W = 1.3;
  const clearance = 0.22;
  const bodyH = 1.38;
  const top = clearance + bodyH;
  const body = new Mesh(rounded(length, bodyH, W, 0.12), paint.lambert(color, { clip: true }));
  body.position.y = clearance + bodyH / 2;
  body.castShadow = true;
  parent.add(body);

  const glass = paint.lambert("glass", { clip: true });
  const bandStart = -length / 2 + (rear ? 0.35 : 0.12);
  const bandEnd = length / 2 + (front ? 0.006 : -0.12);
  box(parent, glass, [bandEnd - bandStart, 0.5, W + 0.016], [(bandStart + bandEnd) / 2, 1.2, 0]);
  if (front) {
    box(parent, glass, [0.02, 0.78, W - 0.18], [length / 2 + 0.006, 1.06, 0]);
    box(
      parent,
      paint.lambert("sign", { clip: true, glow: { key: "sign", light: 0.35, dark: 0.9 } }),
      [0.03, 0.13, W - 0.42],
      [length / 2 + 0.012, top - 0.12, 0],
      {},
    );
    const lamp = paint.lambert("headlight", {
      clip: true,
      glow: { key: "headlight", light: 0.5, dark: 1.2 },
    });
    for (const s of [1, -1])
      box(parent, lamp, [0.03, 0.1, 0.24], [length / 2 + 0.01, 0.48, s * (W / 2 - 0.22)], {});
    box(
      parent,
      paint.lambert("tire", { clip: true }),
      [0.08, 0.16, W - 0.02],
      [length / 2 - 0.02, 0.3, 0],
      {},
    );
  }
  if (rear) {
    const tail = paint.lambert("tail", { clip: true, glow: { key: "tail", light: 0.4, dark: 1 } });
    for (const s of [1, -1])
      box(parent, tail, [0.03, 0.18, 0.14], [-length / 2 - 0.01, 0.62, s * (W / 2 - 0.16)], {});
  }
  box(
    parent,
    paint.lambert("livery", { clip: true }),
    [length - 0.04, 0.09, W + 0.012],
    [0, 0.66, 0],
    {},
  );
  box(
    parent,
    paint.lambert("vehicleRoof", { clip: true }),
    [Math.min(1.8, length * 0.4), 0.16, W - 0.42],
    [0, top + 0.06, 0],
  );
  const doors = doorsAt.map((x) => door(parent, paint, x, 0.86, 1.1, W / 2));
  return { doors, W };
}

/** BRT: an articulated bus, two bodies and the accordion joint between them. */
export function makeBrt(paint: Paint): Vehicle {
  const group = new Group();
  const frontLen = 5.4;
  const jointLen = 0.46;
  const rearLen = 4.4;
  const length = frontLen + jointLen + rearLen;
  const offset = length / 2 - frontLen / 2;

  const head = new Group();
  head.position.x = offset;
  const a = busBody(head, paint, "brt", {
    length: frontLen,
    front: true,
    rear: false,
    doorsAt: [1.55, -0.7],
  });
  wheels(head, paint, [frontLen / 2 - 1.05, -frontLen / 2 + 1.0], {
    radius: 0.27,
    width: 0.2,
    track: a.W / 2 - 0.08,
  });

  const joint = new Group();
  joint.position.x = offset - frontLen / 2 - jointLen / 2;
  const bellows = paint.lambert("cabin", { clip: true });
  box(joint, bellows, [jointLen + 0.04, 1.22, a.W - 0.16], [0, 0.94, 0]);
  const rib = paint.lambert("hub", { clip: true });
  for (const x of [-0.14, 0, 0.14]) box(joint, rib, [0.03, 1.26, a.W - 0.12], [x, 0.94, 0], {});

  const tail = new Group();
  tail.position.x = offset - frontLen / 2 - jointLen - rearLen / 2;
  const b = busBody(tail, paint, "brt", {
    length: rearLen,
    front: false,
    rear: true,
    doorsAt: [0.9],
  });
  wheels(tail, paint, [-rearLen / 2 + 1.1], { radius: 0.27, width: 0.2, track: b.W / 2 - 0.08 });

  group.add(head, joint, tail);
  return { group, length, doors: rememberDoors([...a.doors, ...b.doors]) };
}

/** A regular city bus. */
export function makeBus(paint: Paint): Vehicle {
  const group = new Group();
  const length = 6.2;
  const a = busBody(group, paint, "bus", {
    length,
    front: true,
    rear: true,
    doorsAt: [1.95, -0.5],
  });
  wheels(group, paint, [length / 2 - 1.15, -length / 2 + 1.45], {
    radius: 0.27,
    width: 0.2,
    track: a.W / 2 - 0.08,
  });
  return { group, length, doors: rememberDoors(a.doors) };
}

/** A yellow Rio taxi, to give the bus some company. */
export function makeTaxi(paint: Paint): Vehicle {
  const group = new Group();
  const length = 2.3;
  const W = 1.0;
  const body = new Mesh(rounded(length, 0.46, W, 0.1), paint.lambert("taxi", { clip: true }));
  body.position.y = 0.42;
  body.castShadow = true;
  group.add(body);
  const cabin = new Mesh(rounded(1.25, 0.42, W - 0.1, 0.1), paint.lambert("glass", { clip: true }));
  cabin.position.set(-0.12, 0.8, 0);
  cabin.castShadow = true;
  group.add(cabin);
  box(group, paint.lambert("taxi", { clip: true }), [1.05, 0.04, W - 0.12], [-0.12, 1.02, 0]);
  box(
    group,
    paint.lambert("headlight", { clip: true, glow: { key: "headlight", light: 0.5, dark: 1.2 } }),
    [0.03, 0.08, 0.2],
    [length / 2 + 0.005, 0.46, 0.3],
    {},
  );
  box(
    group,
    paint.lambert("headlight", { clip: true, glow: { key: "headlight", light: 0.5, dark: 1.2 } }),
    [0.03, 0.08, 0.2],
    [length / 2 + 0.005, 0.46, -0.3],
    {},
  );
  box(
    group,
    paint.lambert("tail", { clip: true, glow: { key: "tail", light: 0.4, dark: 1 } }),
    [0.03, 0.08, 0.16],
    [-length / 2 - 0.005, 0.5, 0.32],
    {},
  );
  box(
    group,
    paint.lambert("tail", { clip: true, glow: { key: "tail", light: 0.4, dark: 1 } }),
    [0.03, 0.08, 0.16],
    [-length / 2 - 0.005, 0.5, -0.32],
    {},
  );
  wheels(group, paint, [0.72, -0.72], { radius: 0.19, width: 0.14, track: W / 2 - 0.05 });
  return { group, length, doors: [] };
}

/** A three-car metro train, lead car at +x. Doors on both sides. */
export function makeTrain(paint: Paint): Vehicle {
  const group = new Group();
  const carLen = 5.6;
  const gap = 0.3;
  const cars = 3;
  const length = cars * carLen + (cars - 1) * gap;
  const W = 1.5;
  const clearance = 0.32;
  const bodyH = 1.5;
  const top = clearance + bodyH;
  const shell = paint.lambert("train", { clip: true });
  const glass = paint.lambert("glass", {
    clip: true,
    glow: { key: "windowLit", light: 0, dark: 0.35 },
  });
  const stripe = paint.lambert("trainStripe", { clip: true });
  const dark = paint.lambert("tire", { clip: true });
  const doors: Door[] = [];
  for (let i = 0; i < cars; i++) {
    const car = new Group();
    car.position.x = length / 2 - carLen / 2 - i * (carLen + gap);
    const body = new Mesh(rounded(carLen, bodyH, W, 0.14), shell);
    body.position.y = clearance + bodyH / 2;
    body.castShadow = true;
    car.add(body);
    const lead = i === 0;
    const last = i === cars - 1;
    box(car, glass, [carLen - 0.5, 0.48, W + 0.014], [lead ? 0.1 : 0, 1.36, 0], {});
    box(car, stripe, [carLen - 0.02, 0.13, W + 0.014], [0, 0.82, 0], {});
    box(
      car,
      paint.lambert("vehicleRoof", { clip: true }),
      [carLen - 0.6, 0.08, W - 0.36],
      [0, top + 0.03, 0],
      {},
    );
    for (const x of [-carLen / 2 + 1.0, carLen / 2 - 1.0]) {
      box(car, dark, [1.3, 0.24, W - 0.3], [x, 0.18, 0]);
      for (const dx of [-0.38, 0.38]) {
        for (const s of [1, -1]) {
          const wheel = new Mesh(wheelGeometry, dark);
          wheel.scale.set(0.16, 0.16, 0.08);
          wheel.position.set(x + dx, 0.16, s * (W / 2 - 0.22));
          car.add(wheel);
        }
      }
    }
    for (const s of [1, -1]) {
      for (const x of [-1.35, 1.35]) doors.push(door(car, paint, x, 1.04, 1.28, s * (W / 2)));
    }
    if (lead) {
      box(car, glass, [0.02, 0.62, W - 0.3], [carLen / 2 + 0.006, 1.3, 0], {});
      box(
        car,
        paint.lambert("sign", { clip: true, glow: { key: "sign", light: 0.35, dark: 0.9 } }),
        [0.03, 0.12, W - 0.6],
        [carLen / 2 + 0.012, top - 0.12, 0],
        {},
      );
      const lamp = paint.lambert("headlight", {
        clip: true,
        glow: { key: "headlight", light: 0.6, dark: 1.4 },
      });
      for (const s of [1, -1])
        box(car, lamp, [0.03, 0.12, 0.2], [carLen / 2 + 0.01, 0.62, s * (W / 2 - 0.26)], {});
    }
    if (last) {
      const tail = paint.lambert("tail", {
        clip: true,
        glow: { key: "tail", light: 0.4, dark: 1 },
      });
      for (const s of [1, -1])
        box(car, tail, [0.03, 0.12, 0.16], [-carLen / 2 - 0.01, 0.62, s * (W / 2 - 0.26)], {});
    }
    if (!last) box(car, dark, [gap + 0.1, 1.3, W - 0.4], [-carLen / 2 - gap / 2, 1.0, 0], {});
    group.add(car);
  }
  return { group, length, doors: rememberDoors(doors) };
}

// ---------------------------------------------------------------------------------- the block

/** Copacabana's wave pavement, drawn once per theme. One tile repeats along the sidewalk. */
function waveTexture(paint: Paint) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  paint.onApply((palette) => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const css = ([r, g, b]: readonly number[]) => `rgb(${r} ${g} ${b})`;
    ctx.fillStyle = css(palette.sidewalk);
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = css(palette.wave);
    // Two bands of the wave per tile: a filled ribbon between two sine curves.
    for (const base of [0, 64]) {
      ctx.beginPath();
      for (let x = 0; x <= 256; x += 4) {
        const y = base + 32 + Math.sin((x / 256) * Math.PI * 2) * 18;
        if (x === 0) ctx.moveTo(x, y - 9);
        else ctx.lineTo(x, y - 9);
      }
      for (let x = 256; x >= 0; x -= 4) {
        const y = base + 32 + Math.sin((x / 256) * Math.PI * 2) * 18;
        ctx.lineTo(x, y + 9);
      }
      ctx.closePath();
      ctx.fill();
    }
    texture.needsUpdate = true;
  });
  return texture;
}

/** The ground block: street on top, earth below with the metro tunnel cut open at the front. */
export function makeBlock(paint: Paint) {
  const group = new Group();
  const L = HALF * 2;

  // Earth: a profile in (z, y) extruded along x. The notch is the tunnel, open to the camera.
  // After rotateY(pi/2) a shape point (u, v) lands at (z = -u, y = v), so u = -z.
  const profile = new Shape();
  const r = 0.9;
  profile.moveTo(-BACK, -5);
  profile.lineTo(-FRONT, -5);
  profile.lineTo(-FRONT, TUNNEL_FLOOR);
  profile.lineTo(-TUNNEL_BACK, TUNNEL_FLOOR);
  profile.lineTo(-TUNNEL_BACK, TUNNEL_CEILING - r);
  profile.quadraticCurveTo(-TUNNEL_BACK, TUNNEL_CEILING, -(TUNNEL_BACK + r), TUNNEL_CEILING);
  profile.lineTo(-FRONT, TUNNEL_CEILING);
  profile.lineTo(-FRONT, 0);
  profile.lineTo(-BACK, 0);
  profile.lineTo(-BACK, -5);
  const earthGeometry = new ExtrudeGeometry(profile, {
    depth: L,
    bevelEnabled: false,
    curveSegments: 10,
  });
  earthGeometry.rotateY(Math.PI / 2).translate(-HALF, 0, 0);
  const earth = new Mesh(earthGeometry, paint.lambert("earth"));
  earth.receiveShadow = true;
  // The earth casts, so the street above keeps the tunnel in shade: only its lamps and the train
  // light it, and nothing on the street throws a shadow down through it.
  earth.castShadow = true;
  group.add(earth);

  // Tunnel lining, track, lamps.
  const tunnelH = TUNNEL_FLOOR - (TUNNEL_CEILING - r);
  box(
    group,
    paint.lambert("tunnelWall"),
    [L, -tunnelH, 0.04],
    [0, (TUNNEL_FLOOR + TUNNEL_CEILING - r) / 2, TUNNEL_BACK + 0.02],
    { receive: true },
  );
  box(
    group,
    paint.lambert("trainStripe"),
    [L, 0.14, 0.05],
    [0, TUNNEL_FLOOR + 1.35, TUNNEL_BACK + 0.03],
    {},
  );
  box(
    group,
    paint.lambert("sleeper"),
    [L, 0.06, FRONT - TUNNEL_BACK],
    [0, TUNNEL_FLOOR + 0.03, (FRONT + TUNNEL_BACK) / 2],
    { receive: true },
  );
  const rail = paint.lambert("rail");
  for (const dz of [-0.52, 0.52])
    box(group, rail, [L, 0.06, 0.07], [0, RAIL_TOP - 0.03, TRACK_Z + dz], { receive: true });
  const sleepers = new InstancedMesh(unitBox, paint.lambert("sleeper"), Math.floor(L / 0.7));
  const m = new Object3D();
  for (let i = 0; i < sleepers.count; i++) {
    m.position.set(-HALF + 0.35 + i * 0.7, TUNNEL_FLOOR + 0.07, TRACK_Z);
    m.scale.set(0.2, 0.04, 1.5);
    m.updateMatrix();
    sleepers.setMatrixAt(i, m.matrix);
  }
  sleepers.receiveShadow = true;
  group.add(sleepers);
  const lamps = new InstancedMesh(unitBox, paint.basic("tunnelLight"), Math.floor(L / 3.2));
  for (let i = 0; i < lamps.count; i++) {
    m.position.set(-HALF + 1.6 + i * 3.2, TUNNEL_CEILING - 0.03, 0.7);
    m.scale.set(1.0, 0.04, 0.14);
    m.updateMatrix();
    lamps.setMatrixAt(i, m.matrix);
  }
  group.add(lamps);

  // Street: asphalt, the exclusive bus lane, markings, crossing.
  const ground = { receive: true };
  box(group, paint.lambert("asphalt"), [L, STREET_TOP, 4.8], [0, STREET_TOP / 2, 0], ground);
  box(group, paint.lambert("busLane"), [L, 0.006, 2.2], [0, STREET_TOP + 0.003, NEAR_LANE], ground);
  const yellow = paint.lambert("centerLine");
  for (const dz of [-0.07, 0.07])
    box(group, yellow, [L, 0.01, 0.06], [0, STREET_TOP + 0.006, dz], ground);
  const white = paint.lambert("marking");
  for (const dz of [-2.25, 2.25])
    box(group, white, [L, 0.01, 0.07], [0, STREET_TOP + 0.006, dz], ground);
  for (let i = 0; i < 7; i++)
    box(group, white, [0.34, 0.012, 4.2], [-7.4 + i * 0.66, STREET_TOP + 0.007, 0], ground);

  // Sidewalks: Copacabana waves at the front, plain at the back and on the building lot.
  const waves = waveTexture(paint);
  waves.repeat.set(L / 2.4, 1);
  const front = paint.lambert("sidewalk");
  const top = new MeshLambertMaterial({ map: waves });
  box(
    group,
    [front, front, top, front, front, front],
    [L, CURB_TOP, FRONT - 2.4],
    [0, CURB_TOP / 2, (FRONT + 2.4) / 2],
    ground,
  );
  box(
    group,
    paint.lambert("lot"),
    [L, CURB_TOP, -2.4 - BACK],
    [0, CURB_TOP / 2, (BACK - 2.4) / 2],
    ground,
  );

  return group;
}

/** Shelter, totem and people at the stop on the front sidewalk. */
export function makeStop(paint: Paint) {
  const group = new Group();
  group.position.set(SHELTER_X, CURB_TOP, 3.25);
  const pole = paint.lambert("pole");
  box(group, paint.lambert("shelter"), [3.4, 0.08, 1.15], [0, 1.72, 0]);
  for (const x of [-1.5, 1.5]) box(group, pole, [0.07, 1.7, 0.07], [x, 0.85, 0.45]);
  box(group, pole, [3.0, 0.5, 0.03], [0, 1.2, 0.5]);
  box(group, paint.lambert("vehicleRoof"), [2.0, 0.07, 0.34], [0, 0.46, 0.3]);
  box(group, pole, [0.1, 2.3, 0.1], [-2.3, 1.15, -0.4]);
  box(
    group,
    paint.lambert("stopSign", { glow: { key: "stopSign", light: 0.15, dark: 0.5 } }),
    [0.62, 0.62, 0.06],
    [-2.3, 2.25, -0.4],
  );
  const person = new CapsuleGeometry(0.15, 0.5, 3, 8);
  const people: [PaletteKey, number, number][] = [
    ["personA", -0.6, 0.05],
    ["personB", 0.15, -0.1],
    ["personC", 1.0, 0.1],
  ];
  for (const [key, x, z] of people) {
    const mesh = new Mesh(person, paint.lambert(key));
    mesh.position.set(x, 0.4, z);
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}

const rand = (seed: number) => {
  const s = Math.sin(seed * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** A row of buildings with windows, trees on the back sidewalk, and the hills behind. */
export function makeCity(paint: Paint) {
  const group = new Group();
  const widths = [3.0, 2.4, 3.8, 2.6, 3.4, 2.2, 3.6, 2.8, 3.2];
  const heights = [4.4, 6.8, 3.4, 8.2, 5.2, 3.8, 6.2, 4.6, 7.2];
  const kinds: PaletteKey[] = [
    "building",
    "buildingAlt",
    "building",
    "buildingWarm",
    "building",
    "buildingAlt",
    "buildingWarm",
    "building",
    "buildingAlt",
  ];
  const depth = 2.4;
  const z = -4.4 - depth / 2;
  const windows: { x: number; y: number; z: number; lit: boolean }[] = [];
  let x = -HALF + 0.3;
  for (let i = 0; i < widths.length; i++) {
    const w = widths[i];
    const h = heights[i];
    const cx = x + w / 2;
    box(group, paint.lambert(kinds[i]), [w, h, depth], [cx, CURB_TOP + h / 2, z], {
      cast: true,
      receive: true,
    });
    box(
      group,
      paint.lambert("roof"),
      [w + 0.12, 0.16, depth + 0.12],
      [cx, CURB_TOP + h + 0.08, z],
      { cast: true },
    );
    if (i % 3 === 1)
      box(group, paint.lambert("roof"), [0.9, 0.5, 0.9], [cx - w / 6, CURB_TOP + h + 0.4, z], {
        cast: true,
      });
    const cols = Math.max(1, Math.floor((w - 0.5) / 0.62));
    const rows = Math.max(1, Math.floor((h - 1.2) / 0.85));
    const span = (cols - 1) * 0.62;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        windows.push({
          x: cx - span / 2 + col * 0.62,
          y: CURB_TOP + 1.2 + row * 0.85,
          z: z + depth / 2 + 0.012,
          lit: rand(i * 31 + row * 7 + col) > 0.55,
        });
      }
    }
    x += w + 0.32;
  }
  const panes = new InstancedMesh(unitBox, paint.basic(null), windows.length);
  const m = new Object3D();
  windows.forEach((pane, i) => {
    m.position.set(pane.x, pane.y, pane.z);
    m.scale.set(0.34, 0.46, 0.02);
    m.updateMatrix();
    panes.setMatrixAt(i, m.matrix);
  });
  const tint = new Color();
  paint.onApply((palette) => {
    windows.forEach((pane, i) => {
      setColor(tint, pane.lit ? palette.windowLit : palette.windowDark);
      panes.setColorAt(i, tint);
    });
    if (panes.instanceColor) panes.instanceColor.needsUpdate = true;
  });
  group.add(panes);

  // Trees along the back sidewalk.
  const crown = new IcosahedronGeometry(0.75, 0);
  const trunk = new CylinderGeometry(0.07, 0.1, 1.1, 6);
  for (const [tx, s] of [
    [-12.6, 1],
    [-6.8, 0.85],
    [5.4, 1.1],
    [11.8, 0.9],
  ] as const) {
    const t = new Mesh(trunk, paint.lambert("trunk"));
    t.position.set(tx, CURB_TOP + 0.55, -3.3);
    t.castShadow = true;
    const c = new Mesh(crown, paint.lambert("tree", { flat: true }));
    c.position.set(tx, CURB_TOP + 1.45 * s, -3.3);
    c.scale.setScalar(s);
    c.rotation.y = tx;
    c.castShadow = true;
    group.add(t, c);
  }

  // Pao de Acucar and Morro da Urca, and a long ridge further back: flat silhouettes in the haze.
  const sugarloaf = new Shape();
  sugarloaf.moveTo(-12, 0);
  sugarloaf.bezierCurveTo(-10, 1.6, -8.4, 3.6, -6.6, 3.7);
  sugarloaf.bezierCurveTo(-5.2, 3.8, -4.6, 2.6, -3.4, 2.5);
  sugarloaf.bezierCurveTo(-2.2, 4.5, -1.6, 9.6, 0.6, 9.8);
  sugarloaf.bezierCurveTo(2.4, 9.9, 2.8, 6.0, 3.6, 3.0);
  sugarloaf.bezierCurveTo(4.0, 1.6, 4.6, 0.6, 5.6, 0);
  sugarloaf.lineTo(-12, 0);
  const hill = new Mesh(
    new ExtrudeGeometry(sugarloaf, { depth: 1, bevelEnabled: false, curveSegments: 16 }),
    paint.lambert("hill"),
  );
  hill.position.set(4, -1, -22);
  group.add(hill);
  const ridge = new Shape();
  ridge.moveTo(-22, 0);
  ridge.bezierCurveTo(-18, 3, -14, 6.5, -10, 6.2);
  ridge.bezierCurveTo(-7, 6, -6, 8.4, -3.5, 8.6);
  ridge.bezierCurveTo(-1, 8.8, 2, 5, 6, 4.2);
  ridge.bezierCurveTo(9, 3.6, 12, 1.5, 14, 0);
  ridge.lineTo(-22, 0);
  const far = new Mesh(
    new ExtrudeGeometry(ridge, { depth: 1, bevelEnabled: false, curveSegments: 16 }),
    paint.lambert("hillFar"),
  );
  far.position.set(-6, -1, -30);
  group.add(far);

  return group;
}
