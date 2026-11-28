// Read on the server only, so the metro geometry never reaches this page's client bundle.
import { METRO_LINES } from "@/lib/traffic/metro";
import type { MetroSummary } from "./data";

export const metroSummary = (): MetroSummary[] =>
  METRO_LINES.map((line) => ({
    name: line.name,
    stations: line.stations.length,
    headway: `${(line.headwaySeconds / 60).toLocaleString("pt-BR")} min`,
  }));
