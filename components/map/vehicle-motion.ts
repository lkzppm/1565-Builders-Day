import type { Vehicle } from "@/lib/traffic/types";

const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((22.9 * Math.PI) / 180);
// A jump this long between two readings is a bad fix or a vehicle back from a gap in the feed:
// gliding it across the city would draw a bus driving through buildings.
const TELEPORT_METERS = 1500;
// Under this, two fixes are GPS noise around a stopped vehicle, not a heading.
const MOVED_METERS = 4;

/**
 * Where each bus and BRT is drawn, gliding from where it was drawn to its newest GPS fix, so the
 * map moves continuously instead of jumping every reading. The glide ends on the fix: nothing is
 * extrapolated past it. Arrays are rebuilt per reading only; `step` writes in place.
 */
export class VehicleMotion {
  /** The vehicles drawn, buses first; index i owns current[2i], current[2i + 1] and yaw[i]. */
  vehicles: Vehicle[] = [];
  /** One slice of `vehicles` per mesh: `start` is the slice's first index in `vehicles`. */
  groups: { mode: "onibus" | "brt"; start: number; data: Vehicle[] }[] = [];
  current = new Float64Array(0);
  /** Degrees counter-clockwise from north, as SimpleMeshLayer's getOrientation wants it. */
  yaw = new Float32Array(0);
  private from = new Float64Array(0);
  private to = new Float64Array(0);
  private start = 0;
  private duration = 0;
  private index = new Map<string, number>();
  private fixes = new Map<string, readonly [number, number]>();
  private headings = new Map<string, number>();

  /** A new reading. `glideMs` 0 jumps (prefers-reduced-motion). */
  update(input: Vehicle[], nowMs: number, glideMs: number) {
    this.step(nowMs);
    const buses = input.filter((vehicle) => vehicle.mode === "onibus");
    const brt = input.filter((vehicle) => vehicle.mode === "brt");
    const vehicles = [...buses, ...brt];
    this.groups = [
      { mode: "onibus", start: 0, data: buses },
      { mode: "brt", start: buses.length, data: brt },
    ];
    const previous = this.index;
    const drawn = this.current;
    const n = vehicles.length;
    const from = new Float64Array(n * 2);
    const to = new Float64Array(n * 2);
    const yaw = new Float32Array(n);
    const index = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const vehicle = vehicles[i];
      index.set(vehicle.id, i);
      to[i * 2] = vehicle.lng;
      to[i * 2 + 1] = vehicle.lat;
      const was = previous.get(vehicle.id);
      let fromLng = vehicle.lng;
      let fromLat = vehicle.lat;
      if (was !== undefined && glideMs > 0) {
        fromLng = drawn[was * 2];
        fromLat = drawn[was * 2 + 1];
        if (distance(fromLng, fromLat, vehicle.lng, vehicle.lat) > TELEPORT_METERS) {
          fromLng = vehicle.lng;
          fromLat = vehicle.lat;
        }
      }
      from[i * 2] = fromLng;
      from[i * 2 + 1] = fromLat;
      yaw[i] = -this.heading(vehicle);
    }
    this.vehicles = vehicles;
    this.index = index;
    this.from = from;
    this.to = to;
    this.yaw = yaw;
    this.current = from.slice();
    this.start = nowMs;
    this.duration = glideMs;
    this.step(nowMs);
  }

  /** Writes this frame's positions. True while something is still gliding. */
  step(nowMs: number): boolean {
    const { from, to, current } = this;
    const t = this.duration > 0 ? Math.min(1, (nowMs - this.start) / this.duration) : 1;
    // Linear on purpose: readings chain one after another, and an ease per reading would make
    // every bus surge and brake every 20 seconds.
    for (let i = 0; i < current.length; i++) current[i] = from[i] + (to[i] - from[i]) * t;
    return t < 1;
  }

  /** Buses come first in `vehicles`, so an index past the BRT group's start is a BRT. */
  modeOf(id: string): "onibus" | "brt" | undefined {
    const i = this.index.get(id);
    if (i === undefined) return undefined;
    return i >= (this.groups[1]?.start ?? Number.POSITIVE_INFINITY) ? "brt" : "onibus";
  }

  position(id: string): readonly [number, number] | undefined {
    const i = this.index.get(id);
    return i === undefined ? undefined : [this.current[i * 2], this.current[i * 2 + 1]];
  }

  /** The feed's bearing; else the direction from the last fix to this one; else the last heading. */
  private heading(vehicle: Vehicle): number {
    const last = this.fixes.get(vehicle.id);
    this.fixes.set(vehicle.id, [vehicle.lng, vehicle.lat]);
    let heading = vehicle.bearing;
    if (
      heading === null &&
      last &&
      distance(last[0], last[1], vehicle.lng, vehicle.lat) > MOVED_METERS
    ) {
      const east = (vehicle.lng - last[0]) * M_PER_DEG_LNG;
      const north = (vehicle.lat - last[1]) * M_PER_DEG_LAT;
      heading = (Math.atan2(east, north) * 180) / Math.PI;
    }
    heading ??= this.headings.get(vehicle.id) ?? 0;
    this.headings.set(vehicle.id, heading);
    return heading;
  }
}

function distance(lng1: number, lat1: number, lng2: number, lat2: number) {
  return Math.hypot((lng2 - lng1) * M_PER_DEG_LNG, (lat2 - lat1) * M_PER_DEG_LAT);
}

/** Meters per CSS pixel at this zoom and latitude (MapLibre's 512 px tiles). */
export function metersPerPixel(zoom: number, lat: number) {
  return (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);
}
