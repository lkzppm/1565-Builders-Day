import type { BusLinePath } from "@/lib/traffic/bus-lines";
import type { TrafficSnapshot, VehicleMode } from "@/lib/traffic/types";
import type { MapFocus, MapLayerId } from "@/lib/traffic/view";

/** A bus or BRT line, a metro line, a metro station, or a neighborhood or landmark. */
export type SearchKind = "linha" | "metro" | "estacao" | "lugar";

export type SearchResult = {
  /** Stable across readings: "linha:474", "metro:L1", "estacao:carioca", "lugar:copacabana". */
  id: string;
  kind: SearchKind;
  /** "474", "Linha 1", "Carioca", "Copacabana". */
  title: string;
  /** One short line: "Jacaré ↔ Copacabana", "Estação · Linhas 1 e 2", "Bairro · Zona Sul". */
  subtitle: string;
  /** For "linha" and "metro": the value the map's `line` prop takes ("474", "L1"). Else null. */
  line: string | null;
  mode: VehicleMode | null;
  /** Vehicles of the line in the current reading; null for stations and places. */
  vehicles: number | null;
  /** True when what the result shows is a timetable estimate, not GPS (the metro). */
  estimated: boolean;
  /** Where the camera goes. */
  focus: MapFocus;
  /** The layers to show for this result: exactly these, until the search is cleared. */
  layers: MapLayerId[];
};

export type SearchInput = {
  snapshot: TrafficSnapshot | null;
  /** The planned paths (lib/traffic/bus-lines.ts); null until they load. */
  busLines: BusLinePath[] | null;
};

export type SearchIndex = {
  /** Best matches first. An empty query returns a short list of suggestions. */
  search(query: string, limit?: number): SearchResult[];
  byId(id: string): SearchResult | null;
  /** The lines that pass near a point (planned paths and metro stations), busiest first. */
  near(lng: number, lat: number, radiusMeters?: number): SearchResult[];
};
