"use client";

import { useCallback, useSyncExternalStore } from "react";

// Where the analyst window rests and whether it is folded. It rests in one of four corners, like
// picture in picture: a corner survives any window size, a free position does not.
export const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
export type Corner = (typeof CORNERS)[number];
export type AnalystPlace = { corner: Corner; collapsed: boolean };

export const DEFAULT_PLACE: AnalystPlace = { corner: "top-right", collapsed: false };
export const PLACE_KEY = "rioway:analista";

export const CORNER_NAMES: Record<Corner, string> = {
  "top-left": "Canto superior esquerdo",
  "top-right": "Canto superior direito",
  "bottom-left": "Canto inferior esquerdo",
  "bottom-right": "Canto inferior direito",
};

/** Reads what localStorage held, and falls back to the default on anything it does not expect. */
export function parsePlace(raw: string | null): AnalystPlace {
  if (!raw) return DEFAULT_PLACE;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return DEFAULT_PLACE;
    const { corner, collapsed } = value as Record<string, unknown>;
    if (!CORNERS.includes(corner as Corner) || typeof collapsed !== "boolean") return DEFAULT_PLACE;
    return { corner: corner as Corner, collapsed };
  } catch {
    return DEFAULT_PLACE;
  }
}

/**
 * Where a flick would come to rest, as scroll deceleration would carry it (the projection in
 * Apple's "Designing Fluid Interfaces"). Velocity in px/s, result in px.
 */
export function project(velocity: number, deceleration = 0.998) {
  return ((velocity / 1000) * deceleration) / (1 - deceleration);
}

export type Box = { left: number; top: number; width: number; height: number };
export type Insets = { top: number; side: number; bottom: { left: number; right: number } };

export const sideOf = (corner: Corner) => (corner.endsWith("left") ? "left" : "right");

/** The box a window of this size occupies at rest in each corner of the viewport. */
export function restBoxes(
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  insets: Insets,
): Record<Corner, Box> {
  const box = (corner: Corner): Box => {
    const side = sideOf(corner);
    const left = side === "left" ? insets.side : viewport.width - insets.side - size.width;
    const top = corner.startsWith("top")
      ? insets.top
      : Math.max(insets.top, viewport.height - insets.bottom[side] - size.height);
    return { left, top, width: size.width, height: size.height };
  };
  return Object.fromEntries(CORNERS.map((corner) => [corner, box(corner)])) as Record<Corner, Box>;
}

/** The corner whose resting box is nearest to where the release was heading. */
export function nearestCorner(point: { x: number; y: number }, boxes: Record<Corner, Box>): Corner {
  let best: Corner = "top-right";
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const corner of CORNERS) {
    const box = boxes[corner];
    const distance = Math.hypot(
      box.left + box.width / 2 - point.x,
      box.top + box.height / 2 - point.y,
    );
    if (distance < bestDistance) {
      best = corner;
      bestDistance = distance;
    }
  }
  return best;
}

/** The corner an arrow key leads to: left and right change the side, up and down the edge. */
export function cornerAfterKey(corner: Corner, key: string): Corner | null {
  const [edge, side] = corner.split("-") as ["top" | "bottom", "left" | "right"];
  if (key === "ArrowLeft") return `${edge}-left`;
  if (key === "ArrowRight") return `${edge}-right`;
  if (key === "ArrowUp") return `top-${side}`;
  if (key === "ArrowDown") return `bottom-${side}`;
  return null;
}

/**
 * How far above the bottom edge a window on this side has to rest to keep clear of what the map
 * draws there (the dock with "Trecho da cidade" and "Camadas", the zoom and attribution controls).
 */
export function bottomClearance(
  side: "left" | "right",
  width: number,
  viewport: { width: number; height: number },
  insets: { side: number },
  obstacles: { left: number; right: number; top: number }[],
  gap = 12,
) {
  const left = side === "left" ? insets.side : viewport.width - insets.side - width;
  const right = left + width;
  let bottom = insets.side;
  for (const obstacle of obstacles) {
    if (obstacle.right > left - gap && obstacle.left < right + gap) {
      bottom = Math.max(bottom, viewport.height - obstacle.top + gap);
    }
  }
  return bottom;
}

// localStorage as an external store: the server and the first client render both see the default,
// so hydration matches, and the saved place arrives right after.
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => event.key === PLACE_KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
};
// Private mode or a full quota: the place still holds for this visit.
let memory: string | null = null;
const readRaw = () => {
  try {
    return window.localStorage.getItem(PLACE_KEY) ?? memory;
  } catch {
    return memory;
  }
};
let cache: { raw: string | null; place: AnalystPlace } | null = null;
const snapshot = () => {
  const raw = readRaw();
  if (!cache || cache.raw !== raw) cache = { raw, place: parsePlace(raw) };
  return cache.place;
};
const serverSnapshot = () => DEFAULT_PLACE;

export function useAnalystPlace() {
  const place = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const setPlace = useCallback((next: AnalystPlace | ((current: AnalystPlace) => AnalystPlace)) => {
    const value = typeof next === "function" ? next(snapshot()) : next;
    memory = JSON.stringify(value);
    try {
      window.localStorage.setItem(PLACE_KEY, memory);
    } catch {}
    for (const listener of listeners) listener();
  }, []);
  return [place, setPlace] as const;
}
