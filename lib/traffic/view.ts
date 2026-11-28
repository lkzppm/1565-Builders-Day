// What a screen can ask of the map: which layers to draw and where to point the camera. Kept in
// lib so the search index (lib/search) and the map (components/map) share one vocabulary.

/** The layers a person can switch on and off over the map. */
export const MAP_LAYERS = [
  "onibus",
  "brt",
  "metro",
  "trajetos",
  "lentidao",
  "regioes",
  "agentes",
] as const;
export type MapLayerId = (typeof MAP_LAYERS)[number];

/**
 * Where the camera should go. The map flies there when it is handed a new object, and stays put
 * when handed the same object again.
 */
/**
 * A problem the screen points at: labeled pins at its places, its agent's branch lit, and the
 * camera fitting `frame`. The camera moves once per `id`: a new object with the same id (a new
 * reading of the same problem) moves the pins, not the camera.
 */
export type MapSpotlight = {
  id: string;
  /** The swarm agent whose branch is lit while nothing else is picked. */
  agent?: string | null;
  pins: { lng: number; lat: number; label: string }[];
  /** The points the camera fits, as [lng, lat]. Empty: the pins. */
  frame: [number, number][];
};

export type MapFocus =
  | { kind: "bounds"; west: number; south: number; east: number; north: number }
  | {
      kind: "point";
      lng: number;
      lat: number;
      zoom?: number;
      /** Degrees. Without them the camera keeps its heading and tilts to the map's usual pitch. */
      pitch?: number;
      bearing?: number;
    };
