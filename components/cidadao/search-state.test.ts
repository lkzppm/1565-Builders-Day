import { describe, expect, it } from "vitest";
import type { SearchResult } from "@/lib/search";
import { initialSearchState, searchReducer } from "./search-state";

const line: SearchResult = {
  id: "linha:474",
  kind: "linha",
  title: "474",
  subtitle: "Jacaré ↔ Copacabana",
  line: "474",
  mode: "onibus",
  vehicles: 12,
  estimated: false,
  focus: { kind: "bounds", west: -43.3, south: -22.99, east: -43.18, north: -22.88 },
  layers: ["onibus"],
};

const place: SearchResult = {
  id: "lugar:copacabana",
  kind: "lugar",
  title: "Copacabana",
  subtitle: "Bairro · Zona Sul",
  line: null,
  mode: null,
  vehicles: null,
  estimated: false,
  focus: { kind: "point", lng: -43.18, lat: -22.97, zoom: 14 },
  layers: ["onibus", "brt", "metro", "trajetos"],
};

describe("searchReducer", () => {
  it("shows exactly the result's layers and line, and flies to it", () => {
    const state = searchReducer(initialSearchState(), { type: "pick", result: line });
    expect(state.layers).toEqual(["onibus"]);
    expect(state.line).toBe("474");
    expect(state.focus).toEqual(line.focus);
    expect(state.picked?.id).toBe("linha:474");
  });

  it("hands the map a new focus object on every pick, so picking again flies again", () => {
    const first = searchReducer(initialSearchState(), { type: "pick", result: line });
    const second = searchReducer(first, { type: "pick", result: line });
    expect(second.focus).not.toBe(first.focus);
    expect(second.focus).not.toBe(line.focus);
  });

  it("restores the layers the person had on clear, even after several picks", () => {
    const start = initialSearchState(["onibus", "lentidao"]);
    const picked = searchReducer(searchReducer(start, { type: "pick", result: line }), {
      type: "pick",
      result: place,
    });
    expect(picked.layers).toEqual(place.layers);
    expect(picked.line).toBeNull();
    const cleared = searchReducer(picked, { type: "clear" });
    expect(cleared.layers).toEqual(["onibus", "lentidao"]);
    expect(cleared.picked).toBeNull();
    expect(cleared.saved).toBeNull();
  });

  it("respects a manual toggle while a result is shown and still restores on clear", () => {
    const picked = searchReducer(initialSearchState(), { type: "pick", result: line });
    const toggled = searchReducer(picked, { type: "layers", layers: ["onibus", "lentidao"] });
    expect(toggled.layers).toEqual(["onibus", "lentidao"]);
    expect(toggled.line).toBe("474");
    const cleared = searchReducer(toggled, { type: "clear" });
    expect(cleared.layers).toEqual(["onibus", "brt", "metro", "trajetos"]);
  });

  it("keeps the camera where it is on clear", () => {
    const picked = searchReducer(initialSearchState(), { type: "pick", result: line });
    expect(searchReducer(picked, { type: "clear" }).focus).toBe(picked.focus);
  });

  it("without a pick, toggles just change the layers", () => {
    const state = searchReducer(initialSearchState(), { type: "layers", layers: ["metro"] });
    expect(state.layers).toEqual(["metro"]);
    expect(searchReducer(state, { type: "clear" }).layers).toEqual(["metro"]);
  });

  it("opens route mode with the vehicle layers and restores the result's when it closes", () => {
    const picked = searchReducer(initialSearchState(), { type: "pick", result: place });
    const route = searchReducer(picked, { type: "route", on: true });
    expect(route.route).toBe(true);
    expect(route.layers).toEqual(["onibus", "brt", "metro"]);
    const back = searchReducer(route, { type: "route", on: false });
    expect(back.route).toBe(false);
    expect(back.layers).toEqual(place.layers);
    expect(back.picked?.id).toBe(place.id);
  });

  it("opens route mode before a destination, keeps it through picks and clears", () => {
    const start = initialSearchState(["onibus", "lentidao"]);
    const route = searchReducer(start, { type: "route", on: true });
    expect(route.route).toBe(true);
    const picked = searchReducer(route, { type: "pick", result: place });
    expect(picked.route).toBe(true);
    expect(picked.layers).toEqual(["onibus", "brt", "metro"]);
    const cleared = searchReducer(picked, { type: "clear" });
    expect(cleared.route).toBe(true);
    expect(cleared.picked).toBeNull();
    const closed = searchReducer(cleared, { type: "route", on: false });
    expect(closed.layers).toEqual(["onibus", "lentidao"]);
    // Closing with a destination keeps it as a plain result, with its own layers.
    const closedPicked = searchReducer(picked, { type: "route", on: false });
    expect(closedPicked.layers).toEqual(place.layers);
    expect(searchReducer(closedPicked, { type: "clear" }).layers).toEqual(["onibus", "lentidao"]);
  });

  it("hands the map a new focus object for a trip's bounds", () => {
    const focus = { kind: "point", lng: -43.19, lat: -22.9, zoom: 15 } as const;
    const state = searchReducer(initialSearchState(), { type: "focus", focus });
    expect(state.focus).toEqual(focus);
    expect(state.focus).not.toBe(focus);
  });
});
