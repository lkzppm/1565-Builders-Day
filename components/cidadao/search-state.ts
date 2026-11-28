import type { SearchResult } from "@/lib/search";
import type { MapFocus, MapLayerId } from "@/lib/traffic/view";

/**
 * What the Civil screen asks of the map, and what picking a search result changes. Pure, so it is
 * tested without a map (search-state.test.ts).
 */
export type SearchState = {
  layers: MapLayerId[];
  /** The picked result as it was when picked; the screen refreshes it by id on every reading. */
  picked: SearchResult | null;
  line: string | null;
  focus: MapFocus | null;
  /** The layers the person had before the first pick, put back on clear. */
  saved: MapLayerId[] | null;
  /** Route mode: the origin bar is open, with or without a destination yet. */
  route: boolean;
  /** The layers to put back when route mode closes: the picked result's, or the person's. */
  routeSaved: MapLayerId[] | null;
};

export type SearchAction =
  | { type: "pick"; result: SearchResult }
  | { type: "clear" }
  | { type: "layers"; layers: MapLayerId[] }
  | { type: "focus"; focus: MapFocus }
  | { type: "route"; on: boolean };

export const INITIAL_LAYERS: MapLayerId[] = ["onibus", "brt", "metro", "trajetos"];
/** While a trip is drawn: the vehicles only (the map itself keeps just the trip's lines). */
export const ROUTE_LAYERS: MapLayerId[] = ["onibus", "brt", "metro"];

export function initialSearchState(layers: MapLayerId[] = INITIAL_LAYERS): SearchState {
  return {
    layers: [...layers],
    picked: null,
    line: null,
    focus: null,
    saved: null,
    route: false,
    routeSaved: null,
  };
}

export function searchReducer(state: SearchState, action: SearchAction): SearchState {
  switch (action.type) {
    case "pick":
      return {
        // In route mode the map keeps the vehicle layers; the result's come back when it closes.
        layers: state.route ? state.layers : [...action.result.layers],
        picked: action.result,
        line: action.result.line,
        // A fresh object even for the same result: the map flies whenever it gets a new one.
        focus: { ...action.result.focus },
        // Picking one result after another must still restore what the person had at the start.
        saved: state.saved ?? (state.route ? state.routeSaved : state.layers),
        route: state.route,
        routeSaved: state.route ? [...action.result.layers] : null,
      };
    case "clear":
      // The camera stays where it is: flying back would lose the place the person was looking at.
      if (state.route) {
        // Route mode stays open without a destination; closing it restores the person's layers.
        return {
          ...state,
          picked: null,
          line: null,
          saved: null,
          routeSaved: state.saved ?? state.routeSaved,
        };
      }
      return {
        ...state,
        layers: state.saved ?? state.layers,
        picked: null,
        line: null,
        saved: null,
      };
    case "layers":
      // Toggling by hand while a result is shown is respected, and the saved set is kept for clear.
      return { ...state, layers: [...action.layers] };
    case "focus":
      return { ...state, focus: { ...action.focus } };
    case "route":
      if (action.on === state.route) return state;
      return action.on
        ? { ...state, route: true, routeSaved: state.layers, layers: [...ROUTE_LAYERS] }
        : { ...state, route: false, routeSaved: null, layers: state.routeSaved ?? state.layers };
  }
}

/** The tag on each suggestion: what kind of thing it is, in a word. */
export function kindTag(result: SearchResult): string {
  switch (result.kind) {
    case "linha":
      return result.mode === "brt" ? "BRT" : "Ônibus";
    case "metro":
      return "Metrô";
    case "estacao":
      return "Estação";
    case "lugar":
      // The index tells bairros from landmarks only in the subtitle ("Bairro · Zona Sul").
      return result.subtitle.startsWith("Bairro") ? "Bairro" : "Lugar";
  }
}

export function focusCenter(focus: MapFocus): { lng: number; lat: number } {
  return focus.kind === "point"
    ? { lng: focus.lng, lat: focus.lat }
    : { lng: (focus.west + focus.east) / 2, lat: (focus.south + focus.north) / 2 };
}
