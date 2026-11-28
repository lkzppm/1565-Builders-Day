import {
  type Camera,
  CanvasTexture,
  CircleGeometry,
  Group,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { type Paint, setColor } from "./build";
import { bodies, idle, twinkle } from "./celestial";
import type { Palette, PaletteKey } from "./palette";

// The sun (light theme) and the moon (dark theme) in the diorama's sky: flat, low-poly cut-outs
// like the rest of the model, turned to face the camera, unlit and out of the fog so they stay
// crisp behind the hazy hills. Each sits in a soft halo. By night a scatter of small four-point
// stars comes out behind the hills. celestial.ts holds the timing; this file only builds and poses.

/** Where the bodies hang, in scene units: behind the hills, in the open sky beside the Pao de Acucar. */
export const SKY_WIDE = new Vector3(6.2, 8, -44);
/** Narrow screens stack the copy over the scene's sky, so the body climbs to the free top right. */
export const SKY_NARROW = new Vector3(-1.1, 29.8, -44);

type StarField = { center: Vector3; half: [number, number]; size: number };
const STARS_WIDE: StarField = { center: new Vector3(-15, 3, -62), half: [27, 6.5], size: 0.15 };
const STARS_NARROW: StarField = { center: new Vector3(-18, 28, -62), half: [19, 5.5], size: 0.22 };

/** A white disc fading to nothing, tinted by each halo's material color. */
function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // Pure alpha: white at every stop, so the material color alone sets the hue.
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgb(255 255 255 / 1)");
    g.addColorStop(0.22, "rgb(255 255 255 / 0.55)");
    g.addColorStop(0.5, "rgb(255 255 255 / 0.16)");
    g.addColorStop(1, "rgb(255 255 255 / 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** A star polygon: `points` tips at `outer`, notches at `inner`. The sun's rays. */
function burst(points: number, outer: number, inner: number) {
  const shape = new Shape();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? outer : inner;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  return new ShapeGeometry(shape);
}

/** The disc of radius `r` less a disc of the same radius moved `d` to +x: a crescent lit on -x. */
function crescent(r: number, d: number, segments: number) {
  const h = Math.sqrt(r * r - (d * d) / 4);
  const a = Math.atan2(h, d / 2);
  const shape = new Shape();
  // Outer rim, the long way round through -x; then back up along the shadow's rim.
  shape.absarc(0, 0, r, a, Math.PI * 2 - a, false);
  shape.absarc(d, 0, r, Math.atan2(-h, -d / 2), Math.atan2(h, -d / 2), true);
  return new ShapeGeometry(shape, segments);
}

const rand = (seed: number) => {
  const s = Math.sin(seed * 91.7 + 13.3) * 43758.5453;
  return s - Math.floor(s);
};

export type Sky = {
  group: Group;
  /** Hang the bodies for the layout: beside the hills on wide screens, higher on narrow ones. */
  /** `lift`: world units to raise the bodies by, when the view is shifted down (narrow screens). */
  place: (wide: boolean, lift?: number) => void;
  /** Pose for `night` (0 day, 1 night) at `time`, facing `camera`; `dark`: the palette's theme. */
  update: (night: number, time: number, camera: Camera, dark: boolean) => void;
  /** The visible body's world position and halo color (0..1 sRGB), for the backdrop's glow. */
  light: () => { at: [number, number, number]; color: [number, number, number]; strength: number };
};

export function makeSky(paint: Paint): Sky {
  const group = new Group();
  const glow = glowTexture();
  const materials = new Map<string, MeshBasicMaterial>();
  // Unlit, fog-free, see-through so they can fade; depth-tested so the hills hide them.
  const material = (id: string, map = false) => {
    const m = new MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      map: map ? glow : null,
    });
    materials.set(id, m);
    return m;
  };
  const part = (
    parent: Object3D,
    geometry: CircleGeometry | ShapeGeometry | PlaneGeometry,
    m: Material,
    order: number,
    z = 0,
  ) => {
    const mesh = new Mesh(geometry, m);
    mesh.renderOrder = order;
    mesh.position.z = z;
    parent.add(mesh);
    return mesh;
  };

  // The sun: a soft halo, twelve slow-turning rays and a disc.
  const sun = new Group();
  const sunHalo = part(sun, new PlaneGeometry(1, 1), material("sunHalo", true), 1, -0.3);
  const rays = part(sun, burst(12, 2.55, 1.75), material("sunRay"), 2, -0.1);
  part(sun, new CircleGeometry(1.6, 18), material("sunDisc"), 3);

  // The moon: a halo, the unlit side faintly showing (earthshine), the lit crescent, two craters.
  const moon = new Group();
  const moonHalo = part(moon, new PlaneGeometry(1, 1), material("moonHalo", true), 1, -0.3);
  part(moon, new CircleGeometry(1.4, 16), material("moonShade"), 2, -0.05);
  const face = new Group();
  face.rotation.z = -0.5;
  moon.add(face);
  part(face, crescent(1.4, 0.78, 8), material("moonDisc"), 3);
  const craterA = part(face, new CircleGeometry(0.2, 7), material("moonCrater"), 4, 0.04);
  craterA.position.set(-0.92, 0.38, 0.04);
  const craterB = part(face, new CircleGeometry(0.12, 6), craterA.material as Material, 4, 0.04);
  craterB.position.set(-0.64, -0.66, 0.04);

  // Stars, further back than the hills so the ridge cuts them off, over the sky beside the copy.
  // Two sets twinkle out of phase.
  const stars = new Group();
  const tip = new CircleGeometry(1, 4);
  const STARS = 15;
  const starSets = [0, 1].map((set) => {
    const mesh = new InstancedMesh(tip, material(`star${set}`), STARS);
    mesh.renderOrder = 0;
    stars.add(mesh);
    return mesh;
  });
  const scatter = (field: StarField) => {
    const m = new Object3D();
    m.rotation.z = Math.PI / 4;
    starSets.forEach((mesh, set) => {
      for (let i = 0; i < STARS; i++) {
        const k = i * 2 + set;
        m.position.set(
          (rand(k) * 2 - 1) * field.half[0],
          (rand(k + 40) * 2 - 1) * field.half[1],
          0,
        );
        m.scale.setScalar(field.size * (0.6 + rand(k + 80) * 0.7));
        m.updateMatrix();
        mesh.setMatrixAt(i, m.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    stars.position.copy(field.center);
  };

  const bodies3d = new Group();
  bodies3d.add(sun, moon);
  group.add(bodies3d, stars);

  // Each body keeps the colors of its own theme while it leaves: the sun takes its colors only from
  // a light palette, the moon and stars only from a dark one (both on the first paint).
  const tint = (ids: string[], key: (id: string) => PaletteKey, palette: Palette) => {
    for (const id of ids) {
      const m = materials.get(id);
      if (m) setColor(m.color, palette[key(id)]);
    }
  };
  let first = true;
  const sunIds = ["sunHalo", "sunRay", "sunDisc"];
  const moonIds = ["moonHalo", "moonShade", "moonDisc", "moonCrater", "star0", "star1"];
  const haloColor = { sun: [0, 0, 0], moon: [0, 0, 0] };
  paint.onApply((palette) => {
    if (first || !palette.dark) {
      tint(sunIds, (id) => id as PaletteKey, palette);
      haloColor.sun = palette.sunHalo.map((c) => c / 255);
    }
    if (first || palette.dark) {
      tint(moonIds, (id) => (id.startsWith("star") ? "star" : id) as PaletteKey, palette);
      haloColor.moon = palette.moonHalo.map((c) => c / 255);
    }
    first = false;
  });

  const opacity = (id: string, value: number) => {
    const m = materials.get(id);
    if (m) m.opacity = value;
  };
  let night = 0;
  const where = new Vector3();
  return {
    group,
    place(wide, lift = 0) {
      bodies3d.position.copy(wide ? SKY_WIDE : SKY_NARROW);
      bodies3d.position.y += lift;
      bodies3d.scale.setScalar(wide ? 1 : 1.4);
      scatter(wide ? STARS_WIDE : STARS_NARROW);
    },
    update(n, time, camera, dark) {
      night = n;
      const { sun: s, moon: m } = bodies(n);
      const { float, spin, pulse } = idle(time);
      sun.visible = s.opacity > 0.001;
      moon.visible = m.opacity > 0.001;
      stars.visible = moon.visible;
      sun.position.y = float - s.drop;
      moon.position.y = float * 0.8 - m.drop;
      sun.quaternion.copy(camera.quaternion);
      moon.quaternion.copy(camera.quaternion);
      stars.quaternion.copy(camera.quaternion);
      rays.rotation.z = spin;
      sunHalo.scale.setScalar(12 * pulse);
      moonHalo.scale.setScalar(9 * (2 - pulse));
      opacity("sunHalo", 0.42 * s.opacity);
      for (const id of ["sunRay", "sunDisc"]) opacity(id, s.opacity);
      opacity("moonHalo", 0.42 * m.opacity);
      // The dark earthshine only on a dark page: a leaving moon never shows a grey disc on a light one.
      opacity("moonShade", dark ? 0.5 * m.opacity : 0);
      opacity("moonDisc", m.opacity);
      opacity("moonCrater", m.opacity);
      starSets.forEach((set, i) => {
        (set.material as MeshBasicMaterial).opacity = m.opacity * twinkle(time, i * 2.4);
      });
    },
    light() {
      const { sun: s, moon: m } = bodies(night);
      const body = s.opacity >= m.opacity ? sun : moon;
      const p = body.getWorldPosition(where);
      const color = s.opacity >= m.opacity ? haloColor.sun : haloColor.moon;
      return {
        at: [p.x, p.y, p.z],
        color: [color[0], color[1], color[2]],
        strength: Math.max(s.opacity, m.opacity * 0.7),
      };
    },
  };
}
