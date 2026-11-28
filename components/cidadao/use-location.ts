"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { insideRio } from "@/lib/cidadao/plan";
import type { LocationState, Place } from "@/lib/cidadao/types";

export type { LocationState, Place };
export { insideRio };

/** A fix vaguer than this is not used for anything (spec/07-celular.md). */
export const MAX_ACCURACY_M = 100;
const OPTIONS: PositionOptions = { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 };
const OFF: LocationState = { state: "off" };

function toPlace(position: GeolocationPosition): Place {
  return {
    lng: position.coords.longitude,
    lat: position.coords.latitude,
    label: "Minha localização",
    source: "gps",
    accuracyM: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : undefined,
    at: Math.round(position.timestamp / 1000),
  };
}

const vague = (place: Place) => (place.accuracyM ?? 0) > MAX_ACCURACY_M;

export type LocationSnapshot = {
  location: LocationState;
  /** The last fix was too vague to use: the screen says "localização imprecisa". */
  imprecise: boolean;
};

/**
 * The device position as a small store, apart from React so its transitions are tested with a fake
 * geolocation (use-location.test.ts). It is the only code that reads the position, and it reaches
 * geolocation only from locate(): the browser asks for permission on first use, after a press.
 */
export function createLocationStore(getGeo: () => Geolocation | undefined) {
  let snap: LocationSnapshot = { location: OFF, imprecise: false };
  let watchId: number | null = null;
  let visible = true;
  // A newer locate() or stop() makes an answer still on its way stale.
  let ask = 0;
  const listeners = new Set<() => void>();

  function set(location: LocationState, imprecise = false) {
    snap = { location, imprecise };
    for (const listener of listeners) listener();
  }

  function stopWatch() {
    if (watchId === null) return;
    getGeo()?.clearWatch(watchId);
    watchId = null;
  }

  // Once granted, the dot follows the person while the page is in view.
  function startWatch() {
    if (watchId !== null || !visible || snap.location.state !== "live") return;
    const geo = getGeo();
    if (!geo) return;
    watchId = geo.watchPosition(
      (position) => {
        const place = toPlace(position);
        if (snap.location.state !== "live") return;
        // A stray or vague fix keeps the last good one rather than dropping the trip.
        if (!insideRio(place)) return;
        if (vague(place)) {
          if (!snap.imprecise) set(snap.location, true);
          return;
        }
        set({ state: "live", place });
      },
      () => {},
      OPTIONS,
    );
  }

  function locate(): Promise<LocationState> {
    const geo = getGeo();
    stopWatch();
    const mine = ++ask;
    if (!geo) {
      set({ state: "unavailable" });
      return Promise.resolve(snap.location);
    }
    set({ state: "asking" });
    return new Promise((resolve) => {
      geo.getCurrentPosition(
        (position) => {
          if (mine !== ask) return resolve(snap.location);
          const place = toPlace(position);
          if (!insideRio(place)) set({ state: "outside", place });
          else if (vague(place)) set({ state: "unavailable" }, true);
          else {
            set({ state: "live", place });
            startWatch();
          }
          resolve(snap.location);
        },
        (error) => {
          if (mine !== ask) return resolve(snap.location);
          set({ state: error.code === 1 ? "denied" : "unavailable" });
          resolve(snap.location);
        },
        OPTIONS,
      );
    });
  }

  return {
    getSnapshot: () => snap,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    locate,
    /** Back to "off": the person informed a place by hand, or left the screen. */
    stop() {
      ask++;
      stopWatch();
      set(OFF);
    },
    setVisible(next: boolean) {
      visible = next;
      if (next) startWatch();
      else stopWatch();
    },
    dispose() {
      ask++;
      stopWatch();
      listeners.clear();
    },
  };
}

export type LocationStore = ReturnType<typeof createLocationStore>;

const SERVER: LocationSnapshot = { location: OFF, imprecise: false };

/**
 * The person's position for the Civil screen. Permission is asked only by locate(), from a press.
 * On a later visit where it was already granted (navigator.permissions, where it exists), the
 * screen starts live without asking.
 */
export function useLocation() {
  const [store] = useState(() =>
    createLocationStore(() =>
      typeof navigator === "undefined" ? undefined : navigator.geolocation,
    ),
  );
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, () => SERVER);

  useEffect(() => {
    let live = true;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((status) => {
        if (live && status.state === "granted" && store.getSnapshot().location.state === "off") {
          void store.locate();
        }
      })
      .catch(() => {});
    const sync = () => store.setVisible(document.visibilityState === "visible");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", sync);
      store.dispose();
    };
  }, [store]);

  return {
    location: snap.location,
    imprecise: snap.imprecise,
    /** The GPS place, when live. */
    live: snap.location.state === "live" ? snap.location.place : null,
    locate: store.locate,
    stop: store.stop,
  };
}

/** Meters between two points, close enough at city scale. */
export function metersBetween(a: { lng: number; lat: number }, b: { lng: number; lat: number }) {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

/**
 * The place as last used for planning: it moves only when the person walked more than `meters`,
 * so the nearby list and the trip are not recomputed on every GPS fix.
 */
export function useSettledPlace(place: Place | null, meters = 25): Place | null {
  const [settled, setSettled] = useState<Place | null>(place);
  const moved =
    place === null || settled === null
      ? place !== settled
      : place.source !== settled.source ||
        place.label !== settled.label ||
        metersBetween(place, settled) > meters;
  if (moved) setSettled(place);
  return moved ? place : settled;
}
