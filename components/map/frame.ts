import type { MapColors } from "./map-style";

/** The layers a person can switch on and off over the map. */
export const MAP_LAYERS = ["onibus", "metro", "agentes"] as const;
export type MapLayerId = (typeof MAP_LAYERS)[number];

/** What every animated layer is handed on each frame the map draws. */
export type MapFrame = {
  /** performance.now() of this frame. */
  timeMs: number;
  zoom: number;
  /** Degrees; the camera's compass heading and tilt. */
  bearing: number;
  pitch: number;
  /** prefers-reduced-motion: hold still (no bobbing, no travelling pulses), state changes only. */
  reducedMotion: boolean;
  /** Theme tokens resolved to sRGB bytes; re-read when the theme flips. */
  colors: MapColors;
  /**
   * Where the map is drawing this vehicle on this frame, eased between GPS fixes, so anything
   * that rides a vehicle stays on it. Undefined for a vehicle the map is not drawing.
   */
  vehiclePosition: (vehicleId: string) => readonly [lng: number, lat: number] | undefined;
};
