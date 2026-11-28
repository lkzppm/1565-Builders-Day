import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  type Material,
  Matrix4,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import {
  FAR_LANE,
  HALF,
  makeBlock,
  makeBrt,
  makeBus,
  makeCity,
  makeStop,
  makeTaxi,
  makeTrain,
  NEAR_LANE,
  Paint,
  RAIL_TOP,
  SHELTER_X,
  setColor,
  setDoors,
  TRACK_Z,
} from "./build";
import { stepNight } from "./celestial";
import { cruise, stopAndGo } from "./motion";
import { type Palette, readPalette } from "./palette";
import { makeSky } from "./sky";
import { heroView } from "./view";

export type SceneOptions = {
  /** One still frame, no loop, no parallax (prefers-reduced-motion). */
  still: boolean;
  onFirstFrame: () => void;
  /** WebGL unavailable, or the context was lost. */
  onFailure: (error: unknown) => void;
  /** The context came back after a loss. */
  onRestore: () => void;
};

export type SceneHandle = { setStill: (still: boolean) => void; dispose: () => void };

const FOV = 26;
const TARGET = new Vector3(0, -1.4, -1.2);
const YAW = 0.3;
const PITCH = 0.32;
// The key light comes from the sun's side by day and, cooler and dimmer, from the moon's by night.
const KEY_DAY = new Vector3(9, 22, 16);
const KEY_NIGHT = new Vector3(14, 19, 9);

// Draws the diorama on `canvas`, sized to `host`, colored from `host`'s tokens. Pauses off screen
// and in hidden tabs, follows theme changes, and reports a missing or lost WebGL context.
export function startHeroScene(
  canvas: HTMLCanvasElement,
  host: HTMLElement,
  options: SceneOptions,
): SceneHandle {
  let still = options.still;
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "low-power",
    failIfMajorPerformanceCaveat: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.localClippingEnabled = true;

  const scene = new Scene();
  const paint = new Paint();
  const fog = new Fog(0, 40, 110);
  scene.fog = fog;

  const hemi = new HemisphereLight(0, 0, 1);
  const sun = new DirectionalLight(0, 2.4);
  sun.position.copy(KEY_DAY);
  sun.target.position.set(0, -1, -1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -20,
    right: 20,
    top: 14,
    bottom: -14,
    near: 4,
    far: 60,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);

  scene.add(makeBlock(paint), makeCity(paint), makeStop(paint));
  const brt = makeBrt(paint);
  const bus = makeBus(paint);
  const taxi = makeTaxi(paint);
  const train = makeTrain(paint);
  brt.group.position.set(0, 0.1, NEAR_LANE);
  bus.group.position.set(0, 0.1, FAR_LANE);
  bus.group.rotation.y = Math.PI;
  taxi.group.position.set(0, 0.1, FAR_LANE);
  taxi.group.rotation.y = Math.PI;
  train.group.position.set(0, RAIL_TOP, TRACK_Z);
  train.group.rotation.y = Math.PI;
  scene.add(brt.group, bus.group, taxi.group, train.group);
  const sky = makeSky(paint);
  scene.add(sky.group);

  // Paths: the BRT stops with its front doors at the shelter; the bus and taxi pass the other way;
  // the train runs the tunnel. Phases put everyone in view at the still frame.
  const margin = 0.6;
  const brtPath = stopAndGo({
    from: -HALF - brt.length / 2 - margin,
    to: HALF + brt.length / 2 + margin,
    stop: SHELTER_X - 2.4,
    speed: 4.6,
    brake: 7,
    dwell: 3.6,
    rest: 1.5,
  });
  const TAXI_GAP = bus.length / 2 + 2.4 + taxi.length / 2;
  const busEdge = HALF + bus.length / 2 + margin;
  const busPath = cruise({ from: busEdge, to: -busEdge - TAXI_GAP - 1, speed: 5.2, rest: 3 });
  const trainEdge = HALF + train.length / 2 + margin;
  const trainPath = cruise({ from: trainEdge, to: -trainEdge, speed: 6.5, rest: 4 });
  const stillAt = brtPath.dwellMiddle;
  const busPhase = busPath.timeAt(-6) - stillAt;
  const trainPhase = trainPath.timeAt(-1.5) - stillAt;

  const place = (time: number) => {
    const b = brtPath.at(time);
    brt.group.position.x = b.x;
    setDoors(brt, b.doors);
    // The taxi follows the bus at a fixed gap, so the two never overlap.
    const x = busPath.at(time + busPhase);
    bus.group.position.x = x;
    taxi.group.position.x = x + TAXI_GAP;
    train.group.position.x = trainPath.at(time + trainPhase);
  };

  // Camera: fit the diorama, push it right of the copy on wide screens, drift slowly.
  const camera = new PerspectiveCamera(FOV, 1, 1, 200);
  let distance = 50;
  const layout = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    const vfov = (FOV * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const wide = aspect > 1.2;
    sky.place(wide);
    const room = wide ? 0.56 : 1.08;
    distance = Math.max(16.5 / Math.tan((hfov * room) / 2), 7 / Math.tan(vfov / 2));
    if (wide) camera.setViewOffset(w, h, -w * 0.19, -h * 0.05, w, h);
    else camera.setViewOffset(w, h, 0, -h * 0.2, w, h);
    camera.updateProjectionMatrix();
  };

  let yaw = YAW;
  let pitch = PITCH;
  const aim = { x: 0, y: 0 };
  const lean = { x: 0, y: 0 };
  const placeCamera = (time: number) => {
    const drift = still ? 0 : 1;
    yaw = YAW + drift * (0.05 * Math.sin(time * 0.11) + lean.x * 0.07);
    pitch = PITCH + drift * (0.015 * Math.sin(time * 0.083) - lean.y * 0.035);
    camera.position.set(
      TARGET.x + distance * Math.cos(pitch) * Math.sin(yaw),
      TARGET.y + distance * Math.sin(pitch),
      TARGET.z + distance * Math.cos(pitch) * Math.cos(yaw),
    );
    camera.lookAt(TARGET);
    fog.near = distance * 0.95;
    fog.far = distance * 2.3;
  };

  // Night: 0 in the light theme, 1 in the dark one, eased between over a theme flip (celestial.ts).
  let palette: Palette = readPalette(host);
  let night = palette.dark ? 1 : 0;
  const keyDay = new Color();
  const keyNight = new Color();
  const recolor = () => {
    palette = readPalette(host);
    paint.apply(palette);
    setColor(fog.color, palette.bg);
    setColor(hemi.color, palette.sky);
    setColor(hemi.groundColor, palette.ground);
    setColor(keyDay, palette.tunnelLight);
    setColor(keyNight, palette.moonLight);
  };
  recolor();
  const light = () => {
    sun.color.lerpColors(keyDay, keyNight, night);
    sun.position.lerpVectors(KEY_DAY, KEY_NIGHT, night);
    hemi.intensity = 2.2 - 0.7 * night;
    sun.intensity = 2.1 - 0.8 * night;
  };

  // The loop.
  let disposed = false;
  let lost = false;
  let visible = true;
  let raf = 0;
  let last = 0;
  let clock = stillAt - 7;
  let first = true;
  const animating = () => !still && visible && !document.hidden && !lost && !disposed;
  const nightTarget = () => (palette.dark ? 1 : 0);

  // The camera as the hero's backdrop reads it (view.ts), so the map behind continues this world.
  const inverse = new Matrix4();
  const ahead = new Vector3();
  const publish = () => {
    inverse.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    camera.getWorldDirection(ahead);
    const { x, y, z } = camera.position;
    heroView.publish({
      inverse: inverse.elements,
      eye: [x, y, z],
      ahead: [ahead.x, ahead.y, ahead.z],
      fog: [fog.near, fog.far],
      sky: sky.light(),
    });
  };

  const render = () => {
    place(still ? stillAt : clock);
    placeCamera(still ? 0 : clock);
    light();
    sky.update(night, still ? 0 : clock, camera, palette.dark);
    renderer.render(scene, camera);
    publish();
    if (first) {
      first = false;
      options.onFirstFrame();
    }
  };
  const tick = (now: number) => {
    raf = 0;
    if (!animating()) return;
    const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 0;
    last = now;
    clock += dt;
    night = stepNight(night, nightTarget(), dt);
    const k = 1 - Math.exp(-dt * 3);
    lean.x += (aim.x - lean.x) * k;
    lean.y += (aim.y - lean.y) * k;
    render();
    raf = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (disposed || lost) return;
    if (animating()) {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    } else if (still && visible) render();
  };
  /** Redraw once now even if paused (resize, theme). */
  const redraw = () => {
    if (disposed || lost) return;
    if (!raf) render();
  };

  const cleanups: (() => void)[] = [];
  const resize = new ResizeObserver(() => {
    layout();
    redraw();
  });
  resize.observe(host);
  cleanups.push(() => resize.disconnect());

  const seen = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    wake();
  });
  seen.observe(host);
  cleanups.push(() => seen.disconnect());

  const onVisibility = () => wake();
  document.addEventListener("visibilitychange", onVisibility);
  cleanups.push(() => document.removeEventListener("visibilitychange", onVisibility));

  // A theme flip sets the sun and raises the moon (or back) while the loop runs; paused or still,
  // the sky jumps to the new end at once.
  const onTheme = () => {
    recolor();
    if (!animating()) night = nightTarget();
    redraw();
  };
  const theme = new MutationObserver(onTheme);
  theme.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "class", "style"],
  });
  const scheme = matchMedia("(prefers-color-scheme: light)");
  scheme.addEventListener("change", onTheme);
  cleanups.push(() => {
    theme.disconnect();
    scheme.removeEventListener("change", onTheme);
  });

  // Parallax follows a mouse anywhere over the page; it never captures the pointer.
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const onPointer = (event: PointerEvent) => {
    if (!fine.matches || event.pointerType !== "mouse") return;
    const rect = host.getBoundingClientRect();
    aim.x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
    aim.y = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height) * 2 - 1));
  };
  window.addEventListener("pointermove", onPointer, { passive: true });
  cleanups.push(() => window.removeEventListener("pointermove", onPointer));

  const onLost = (event: Event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(raf);
    raf = 0;
    heroView.publish(null);
    options.onFailure(new Error("WebGL context lost"));
  };
  const onRestored = () => {
    lost = false;
    first = true;
    options.onRestore();
    wake();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  cleanups.push(() => {
    canvas.removeEventListener("webglcontextlost", onLost);
    canvas.removeEventListener("webglcontextrestored", onRestored);
  });

  layout();
  placeCamera(0);
  if (still) render();
  else wake();

  return {
    setStill(next) {
      still = next;
      if (still) night = nightTarget();
      cancelAnimationFrame(raf);
      raf = 0;
      if (still) redraw();
      else wake();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      heroView.publish(null);
      for (const fn of cleanups.reverse()) fn();
      const materials = new Set<Material>();
      const textures = new Set<Texture>();
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        for (const material of [object.material].flat() as Material[]) materials.add(material);
      });
      for (const material of materials) {
        for (const value of Object.values(material))
          if (value instanceof Texture) textures.add(value);
        material.dispose();
      }
      for (const texture of textures) texture.dispose();
      sun.shadow.map?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
