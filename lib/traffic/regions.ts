import data from "./regions.json";

// The five operational regions RioWay's regional agents use (regionOf in lib/swarm/build-swarm.ts),
// cut out of the municipality's outline by scripts/build-regions.mjs. Straight cuts, not the
// city's official boundaries.

export type LngLat = [number, number];

export type RegionShape = {
  id: string;
  name: string;
  anchor: LngLat;
  /** Closed rings, one per piece of land the region covers (first point not repeated). */
  pieces: LngLat[][];
};

const pairs = (flat: number[]): LngLat[] => {
  const points: LngLat[] = [];
  for (let i = 0; i < flat.length; i += 2) points.push([flat[i], flat[i + 1]]);
  return points;
};

export const REGION_SHAPES: RegionShape[] = data.regions.map((region) => ({
  id: region.id,
  name: region.name,
  anchor: [region.anchor[0], region.anchor[1]],
  pieces: region.pieces.map(pairs),
}));

/** The lines where one region meets another, only where they run over land. */
export const REGION_BORDERS: LngLat[][] = data.borders.map(pairs);

/** The municipality's outline: the mainland and the large islands. */
export const CITY_OUTLINE: LngLat[][] = data.outline.map(pairs);
