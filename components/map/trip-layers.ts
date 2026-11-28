import type { Layer } from "@deck.gl/core";
import { PathLayer, ScatterplotLayer } from "@deck.gl/layers";
import type { Opcao, Perna, Place } from "@/lib/cidadao/types";
import type { MapColors } from "./map-style";
import type { Rgb } from "./read-tokens";
import { metersPerPixel } from "./vehicle-motion";

type LngLat = { lng: number; lat: number };

export type TripSceneInput = {
  origin: Place | null;
  destination: Place | null;
  trip: Opcao | null;
  colors: MapColors;
  zoom: number;
};

/** The trip's layers in drawing order: `beneath` goes under the vehicles, `above` over them. */
export type TripLayers = { beneath: Layer[]; above: Layer[] };

// Past this the ring says nothing more than "somewhere around here", and it would wash out a
// whole neighborhood.
const ACCURACY_CAP_M = 400;
// Walking dots: never closer than this on the ground, nor than this many pixels on screen, so the
// line stays dotted at city zoom instead of merging into a solid stroke.
const WALK_DOT_M = 25;
const WALK_DOT_PX = 9;

const M_PER_DEG_LAT = 111_320;

// Markers sized in pixels face the camera (under pitch a flat circle squashes to a sliver) and
// skip the depth test, or the ground and the accuracy disc would cut their lower half.
const UPRIGHT = { billboard: true, parameters: { depthCompare: "always" } } as const;

type Dot = { position: [number, number] };
type Stop = { position: [number, number]; color: Rgb };
type Ride = { path: [number, number][]; color: Rgb };

/** Evenly spaced points on the straight line from `from` to `to`, both ends included. */
export function walkDots(from: LngLat, to: LngLat, spacingMeters: number): Dot[] {
  const mPerDegLng = M_PER_DEG_LAT * Math.cos((from.lat * Math.PI) / 180);
  const meters = Math.hypot((to.lng - from.lng) * mPerDegLng, (to.lat - from.lat) * M_PER_DEG_LAT);
  const steps = Math.max(1, Math.round(meters / spacingMeters));
  const dots: Dot[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    dots.push({
      position: [from.lng + (to.lng - from.lng) * t, from.lat + (to.lat - from.lat) * t],
    });
  }
  return dots;
}

/** The color a ridden stretch is drawn in: the same tokens the map uses for that mode. */
export function rideColor(colors: MapColors, modo: Perna["modo"], servico?: string): Rgb {
  if (modo === "metro" && (servico === "L1" || servico === "L2" || servico === "L4")) {
    return colors[servico];
  }
  return modo === "brt" ? colors.brtLine : colors.busLinePicked;
}

const at = ([lng, lat]: [number, number]): LngLat => ({ lng, lat });

/**
 * The person, the destination and the trip, as flat layers on the ground. Static until an input
 * changes; the zoom only matters by whole steps (the spacing of the walking dots).
 */
export function tripLayers({
  origin,
  destination,
  trip,
  colors,
  zoom,
}: TripSceneInput): TripLayers {
  const beneath: Layer[] = [];
  const above: Layer[] = [];
  const casing: Rgb = colors.bg;

  if (trip) {
    const lat = origin?.lat ?? destination?.lat ?? -22.9;
    const spacing = Math.max(WALK_DOT_M, WALK_DOT_PX * metersPerPixel(Math.floor(zoom), lat));
    const dots: Dot[] = [];
    const rides: Ride[] = [];
    const stops: Stop[] = [];
    for (const perna of trip.pernas) {
      const path = perna.tracado;
      if (!path || path.length < 2) continue;
      if (perna.tipo === "a_pe") {
        for (let i = 1; i < path.length; i++) {
          dots.push(...walkDots(at(path[i - 1]), at(path[i]), spacing));
        }
        continue;
      }
      const color = rideColor(colors, perna.modo, perna.servico);
      rides.push({ path, color });
      stops.push({ position: path[0], color }, { position: path[path.length - 1], color });
    }
    beneath.push(
      new ScatterplotLayer<Dot>({
        id: "trip-walk",
        data: dots,
        getPosition: (dot) => dot.position,
        getFillColor: [...colors.fgMuted, 235],
        getLineColor: [...casing, 200],
        stroked: true,
        radiusUnits: "pixels",
        ...UPRIGHT,
        getRadius: 2.75,
        lineWidthUnits: "pixels",
        getLineWidth: 1,
      }),
      // A wide soft casing under the line keeps it legible over any basemap and over the roads.
      new PathLayer<Ride>({
        id: "trip-ride-casing",
        data: rides,
        getPath: (ride) => ride.path,
        getColor: [...casing, 210],
        getWidth: 11,
        widthUnits: "pixels",
        capRounded: true,
        jointRounded: true,
      }),
      new PathLayer<Ride>({
        id: "trip-ride",
        data: rides,
        getPath: (ride) => ride.path,
        getColor: (ride) => [...ride.color, 255],
        getWidth: 5.5,
        widthUnits: "pixels",
        capRounded: true,
        jointRounded: true,
      }),
      new ScatterplotLayer<Stop>({
        id: "trip-stops",
        data: stops,
        getPosition: (stop) => stop.position,
        getFillColor: casing,
        getLineColor: (stop) => stop.color,
        stroked: true,
        radiusUnits: "pixels",
        ...UPRIGHT,
        getRadius: 6,
        lineWidthUnits: "pixels",
        getLineWidth: 3,
      }),
    );
  }

  if (destination) {
    above.push(
      new ScatterplotLayer<Dot>({
        id: "trip-destination",
        data: [{ position: [destination.lng, destination.lat] }],
        getPosition: (dot) => dot.position,
        getFillColor: colors.accent,
        getLineColor: casing,
        stroked: true,
        radiusUnits: "pixels",
        ...UPRIGHT,
        getRadius: 5,
        lineWidthUnits: "pixels",
        getLineWidth: 2,
      }),
    );
  }

  if (origin) {
    const here: Dot[] = [{ position: [origin.lng, origin.lat] }];
    if (origin.accuracyM !== undefined && origin.accuracyM > 0) {
      above.push(
        new ScatterplotLayer<Dot>({
          id: "origin-accuracy",
          data: here,
          getPosition: (dot) => dot.position,
          getFillColor: [...colors.accent, 38],
          getLineColor: [...colors.accent, 110],
          stroked: true,
          getRadius: Math.min(origin.accuracyM, ACCURACY_CAP_M),
          lineWidthUnits: "pixels",
          getLineWidth: 1,
        }),
      );
    }
    above.push(
      // A soft halo first, so the dot lifts off busy streets the way a location dot does.
      new ScatterplotLayer<Dot>({
        id: "origin-halo",
        data: here,
        getPosition: (dot) => dot.position,
        getFillColor: [...colors.accent, 60],
        radiusUnits: "pixels",
        ...UPRIGHT,
        getRadius: 14,
      }),
      new ScatterplotLayer<Dot>({
        id: "origin",
        data: here,
        getPosition: (dot) => dot.position,
        getFillColor: colors.accent,
        getLineColor: colors.locationRing,
        stroked: true,
        radiusUnits: "pixels",
        ...UPRIGHT,
        getRadius: 8,
        lineWidthUnits: "pixels",
        getLineWidth: 3,
      }),
    );
  }
  return { beneath, above };
}

/**
 * The same layers handed back while nothing they depend on changed: deck.gl then has nothing to
 * diff, and the dots are not rebuilt on every frame.
 */
export function tripLayerCache() {
  let key: unknown[] = [];
  let built: TripLayers = { beneath: [], above: [] };
  return (input: TripSceneInput & { colorVersion: number }): TripLayers => {
    const next = [
      input.origin,
      input.destination,
      input.trip,
      input.colorVersion,
      input.trip ? Math.floor(input.zoom) : 0,
    ];
    if (next.some((value, index) => value !== key[index])) {
      key = next;
      built = tripLayers(input);
    }
    return built;
  };
}
