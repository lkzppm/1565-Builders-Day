import { type Rgb, readTokens } from "@/components/map/read-tokens";

// Every color in the scene is a CSS expression over the semantic tokens in styles/tokens.css,
// resolved against the hero (so its color-scheme and light-dark() apply). light-dark() picks a
// different mix per theme where one mix cannot work in both: asphalt is dark in either.
const mix = (a: string, pct: number, b: string) => `color-mix(in oklab, ${a} ${pct}%, ${b})`;
const ld = (light: string, dark: string) => `light-dark(${light}, ${dark})`;
/** The lightest color in either theme. */
const LIGHT = ld("var(--bg)", "var(--fg)");
const ASPHALT = ld(mix("var(--fg)", 74, "var(--bg)"), mix("var(--fg)", 15, "var(--bg)"));

export const PALETTE = {
  bg: "var(--bg)",
  earth: ld(mix("var(--fg)", 20, "var(--bg-sunken)"), mix("var(--fg)", 7, "var(--bg-raised)")),
  tunnelWall: ld(mix("var(--fg)", 3, "var(--bg-raised)"), mix("var(--fg)", 12, "var(--bg-raised)")),
  tunnelLight: LIGHT,
  asphalt: ASPHALT,
  busLane: mix("var(--accent)", 22, ASPHALT),
  marking: ld("var(--bg)", mix("var(--fg)", 62, "var(--bg)")),
  centerLine: "var(--warning)",
  sidewalk: "var(--bg-raised)",
  wave: ld(mix("var(--fg)", 82, "var(--bg)"), mix("var(--fg)", 48, "var(--bg-raised)")),
  lot: mix("var(--fg)", 5, "var(--bg-raised)"),
  building: mix("var(--fg)", 6, "var(--bg-raised)"),
  buildingAlt: mix("var(--accent)", 14, "var(--bg-raised)"),
  buildingWarm: mix("var(--accent-2)", 12, "var(--bg-raised)"),
  roof: mix("var(--fg)", 14, "var(--bg-raised)"),
  windowDark: ld(mix("var(--fg)", 30, "var(--bg-raised)"), mix("var(--fg)", 10, "var(--bg)")),
  windowLit: ld(mix("var(--accent)", 22, "var(--bg)"), mix("var(--warning)", 62, "var(--fg)")),
  hill: ld(
    mix("var(--accent)", 20, "var(--bg-sunken)"),
    mix("var(--accent)", 16, "var(--bg-raised)"),
  ),
  hillFar: ld(
    mix("var(--accent)", 12, "var(--bg-sunken)"),
    mix("var(--accent)", 9, "var(--bg-raised)"),
  ),
  tree: mix("var(--success)", 55, ld("var(--bg-sunken)", "var(--bg-raised)")),
  trunk: mix("var(--fg)", 45, "var(--bg-sunken)"),
  brt: "var(--accent)",
  bus: "var(--accent-2)",
  taxi: "var(--warning)",
  livery: "var(--primary-fg)",
  vehicleRoof: mix("var(--fg)", 8, "var(--bg-raised)"),
  glass: ld(mix("var(--fg)", 80, "var(--accent)"), mix("var(--bg)", 62, "var(--accent)")),
  cabin: ld(mix("var(--fg)", 92, "var(--bg)"), "var(--bg-sunken)"),
  tire: ld(mix("var(--fg)", 90, "var(--bg)"), "var(--bg-sunken)"),
  hub: mix("var(--fg-muted)", 60, "var(--bg-raised)"),
  train: ld(
    mix("var(--fg-muted)", 28, "var(--bg-raised)"),
    mix("var(--fg-muted)", 55, "var(--bg-raised)"),
  ),
  trainStripe: "var(--success)",
  rail: mix("var(--fg-muted)", 70, "var(--bg)"),
  sleeper: mix("var(--fg)", 22, "var(--bg-sunken)"),
  headlight: mix("var(--warning)", 30, LIGHT),
  tail: "var(--danger)",
  sign: "var(--warning)",
  shelter: mix("var(--accent)", 55, "var(--bg-raised)"),
  pole: mix("var(--fg)", 55, "var(--bg)"),
  stopSign: "var(--accent)",
  personA: "var(--accent-2)",
  personB: "var(--fg-muted)",
  personC: "var(--accent)",
  sky: mix("var(--accent)", 14, LIGHT),
  ground: "var(--bg-sunken)",
  // The sun takes the warning token's warm hue, paled toward the light; read in the light theme.
  sunHalo: "var(--warning)",
  sunRay: mix("var(--warning)", 50, LIGHT),
  sunDisc: mix("var(--warning)", 66, LIGHT),
  // The moon is the lightest color with a trace of the same warmth; read in the dark theme.
  moonHalo: mix("var(--accent)", 55, LIGHT),
  moonShade: mix("var(--fg)", 16, "var(--bg-raised)"),
  moonDisc: mix("var(--warning)", 16, LIGHT),
  moonCrater: mix("var(--fg-muted)", 32, mix("var(--warning)", 16, LIGHT)),
  star: mix("var(--warning)", 10, LIGHT),
  /** The key light by night: cooler, toward the accent. */
  moonLight: mix("var(--accent)", 38, LIGHT),
} as const;

export type PaletteKey = keyof typeof PALETTE;
export type Palette = Record<PaletteKey, Rgb> & { dark: boolean };

export function readPalette(host: Element): Palette {
  const colors = readTokens(host, PALETTE);
  const [r, g, b] = colors.bg;
  const dark = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.5;
  return { ...colors, dark };
}
