import type { StyleSpecification } from "maplibre-gl";
import { css, type Rgb, readTokens } from "./read-tokens";

// Every color the map draws, as an expression over the theme tokens.
const TOKENS = {
  ground: "var(--bg-sunken)",
  water: "color-mix(in oklab, var(--accent) 22%, var(--bg-sunken))",
  green: "color-mix(in oklab, var(--success) 14%, var(--bg-sunken))",
  road: "color-mix(in oklab, var(--fg) 16%, var(--bg-sunken))",
  highway: "color-mix(in oklab, var(--fg) 34%, var(--bg-sunken))",
  building: "var(--bg-raised)",
  label: "var(--fg-muted)",
  halo: "var(--bg)",
  slow: "var(--band-slow)",
  medium: "var(--band-medium)",
  free: "var(--band-free)",
  busLine: "var(--bus-line)",
  brtLine: "var(--brt-line)",
  busLinePicked: "var(--bus-line-picked)",
  brt: "var(--accent)",
  accent: "var(--accent)",
  accent2: "var(--accent-2)",
  agentVeiculo: "var(--agent-veiculo)",
  agentLinha: "var(--agent-linha)",
  agentRota: "var(--agent-rota)",
  agentRegional: "var(--agent-regional)",
  fg: "var(--fg)",
  fgMuted: "var(--fg-muted)",
  // The ring around the person's dot: light on both themes, as a location dot is.
  locationRing: "light-dark(var(--bg), var(--fg))",
  raised: "var(--bg-raised)",
  bg: "var(--bg)",
  paper: "var(--paper)",
  L1: "var(--metro-1)",
  L2: "var(--metro-2)",
  L4: "var(--metro-4)",
  regionCentro: "var(--region-centro)",
  regionZonaSul: "var(--region-zona-sul)",
  regionZonaNorte: "var(--region-zona-norte)",
  regionBarra: "var(--region-barra)",
  regionZonaOeste: "var(--region-zona-oeste)",
} as const;

export type MapColors = Record<keyof typeof TOKENS, Rgb>;

export const readMapColors = (host: Element): MapColors => readTokens(host, TOKENS);

// OpenFreeMap: keyless vector tiles in the OpenMapTiles schema (OpenStreetMap data), which carry
// building heights. A minimal style of our own instead of a stock one, so it follows the theme.
/** From this zoom in the buildings rise; in the lite form (a phone), only close in. */
export const BUILDINGS_ZOOM = 13;
export const LITE_BUILDINGS_ZOOM = 15;

export function buildMapStyle(colors: MapColors, lite = false): StyleSpecification {
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: { osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
    layers: [
      { id: "ground", type: "background", paint: { "background-color": css(colors.ground) } },
      {
        id: "green",
        type: "fill",
        source: "osm",
        "source-layer": "landcover",
        paint: { "fill-color": css(colors.green) },
      },
      {
        id: "park",
        type: "fill",
        source: "osm",
        "source-layer": "park",
        paint: { "fill-color": css(colors.green) },
      },
      {
        id: "water",
        type: "fill",
        source: "osm",
        "source-layer": "water",
        paint: { "fill-color": css(colors.water) },
      },
      {
        id: "roads",
        type: "line",
        source: "osm",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["secondary", "tertiary", "minor"]]],
        minzoom: 11,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": css(colors.road),
          "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 11, 0.4, 16, 5],
        },
      },
      {
        id: "highways",
        type: "line",
        source: "osm",
        "source-layer": "transportation",
        filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary"]]],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": css(colors.highway),
          "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 9, 0.8, 16, 9],
        },
      },
      {
        id: "buildings",
        type: "fill-extrusion",
        source: "osm",
        "source-layer": "building",
        minzoom: lite ? LITE_BUILDINGS_ZOOM : BUILDINGS_ZOOM,
        paint: {
          "fill-extrusion-color": css(colors.building),
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 6],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.85,
        },
      },
      {
        id: "places",
        type: "symbol",
        source: "osm",
        "source-layer": "place",
        filter: ["in", ["get", "class"], ["literal", ["city", "town", "suburb", "neighbourhood"]]],
        layout: {
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 12,
        },
        paint: {
          "text-color": css(colors.label),
          "text-halo-color": css(colors.halo),
          "text-halo-width": 1.2,
        },
      },
    ],
  };
}
