// A camera that a 3D scene publishes and a backdrop reads, so a flat shader behind the scene can
// continue its world in the same perspective (shaders/city.wgsl). The scene publishes after each
// frame it renders and null when it stops; readers get the latest value and a nudge on change.

export type Vec3 = readonly [number, number, number];

export type BackdropCamera = {
  /** Clip space to world, inverse(projection * view), column-major, WebGL clip depth (-1..1). */
  inverse: ArrayLike<number>;
  eye: Vec3;
  /** Unit forward vector. */
  ahead: Vec3;
  /** The scene's linear fog over view depth, as three.js Fog: [near, far]. */
  fog: readonly [number, number];
  /** A light in the scene's sky (its sun or moon): world position, halo color in 0..1 sRGB, and
   * how much of it shows (0..1). Shaders glow around it and mirror it on water. */
  sky?: { at: Vec3; color: Vec3; strength: number };
};

export type CameraFeed = {
  read: () => BackdropCamera | null;
  subscribe: (listener: () => void) => () => void;
};

export function createCameraFeed(): CameraFeed & {
  publish: (camera: BackdropCamera | null) => void;
} {
  let current: BackdropCamera | null = null;
  const listeners = new Set<() => void>();
  return {
    read: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(camera) {
      current = camera;
      for (const listener of listeners) listener();
    },
  };
}
