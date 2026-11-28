import { distanceMeters } from "./places";
import type { Vehicle } from "./types";

// The speed the GPS reports is the speed at the instant of the fix: it reads 0 at every bus stop
// and red light, so a quarter of a moving fleet looks parked and a busy stop looks like a jam.
// Measured on 2026-11-28 with two readings 82 s apart: of the 389 vehicles reporting 0 km/h, 63%
// had covered ground at more than 10 km/h. This measures speed the other way, as distance over
// time between a vehicle's fixes, so a short stop is averaged into the trip around it.

type Fix = { lng: number; lat: number; timestamp: number };

/** Fixes closer in time than this are mostly GPS jitter, not movement. */
const MIN_BASELINE_S = 20;
/** The average runs over at most this long: enough to hold a stop or a red light. */
const MAX_BASELINE_S = 120;
/** A vehicle unseen for this long is dropped from memory. */
const FORGET_AFTER_S = 600;
/** Faster than a city bus gets, even on an expressway: a position jump, not a speed. */
const GLITCH_KMH = 100;

/**
 * Keeps each vehicle's last fixes and turns a fresh reading into one with measured speeds.
 * A vehicle with no earlier fix to compare with keeps the reported speed, marked "instant".
 */
export function createSpeedTracker() {
  const history = new Map<string, Fix[]>();

  return {
    measure(vehicles: Vehicle[], nowSeconds: number): Vehicle[] {
      const measured = vehicles.map((vehicle): Vehicle => {
        const key = `${vehicle.mode}:${vehicle.id}`;
        const fixes = (history.get(key) ?? []).filter(
          (fix) => vehicle.timestamp - fix.timestamp <= MAX_BASELINE_S,
        );
        const last = fixes.at(-1);
        // A repeated fix is the same evidence twice: it adds nothing to the track.
        if (!last || vehicle.timestamp > last.timestamp) {
          fixes.push({ lng: vehicle.lng, lat: vehicle.lat, timestamp: vehicle.timestamp });
        }
        history.set(key, fixes);

        // The oldest fix in the window gives the longest baseline, which is the steadiest.
        const from = fixes.find((fix) => vehicle.timestamp - fix.timestamp >= MIN_BASELINE_S);
        if (!from) return { ...vehicle, speedFrom: "instant" };
        const kmh = (distanceMeters(from, vehicle) / (vehicle.timestamp - from.timestamp)) * 3.6;
        if (kmh > GLITCH_KMH) return { ...vehicle, speedFrom: "instant" };
        return { ...vehicle, speedKmh: Math.round(kmh * 10) / 10, speedFrom: "track" };
      });

      for (const [key, fixes] of history) {
        const last = fixes.at(-1);
        if (!last || nowSeconds - last.timestamp > FORGET_AFTER_S) history.delete(key);
      }
      return measured;
    },
  };
}
