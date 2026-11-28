import { describe, expect, it } from "vitest";
import type { BusLinePath } from "@/lib/traffic/bus-lines";
import type { Vehicle } from "@/lib/traffic/types";
import type { MapLayerId } from "./frame";
import type { MapColors } from "./map-style";
import { MetroFrame } from "./metro-frame";
import { type SceneInput, trafficLayers } from "./traffic-layers";
import { VehicleMotion } from "./vehicle-motion";

const colors = new Proxy({}, { get: () => [10, 20, 30] }) as MapColors;

const vehicle = (id: string, mode: "onibus" | "brt"): Vehicle =>
  ({ id, mode, line: "474", lng: -43.2, lat: -22.9, speedKmh: 20, bearing: 0 }) as Vehicle;

const busLines = [
  { line: { line: "474", name: "Jacaré x Copacabana", mode: "onibus" }, path: [] },
  { line: { line: "10", name: "Transoeste", mode: "brt" }, path: [] },
] as unknown as BusLinePath[];

function ids(layers: MapLayerId[], extra: Partial<SceneInput> = {}) {
  const motion = new VehicleMotion();
  motion.update([vehicle("bus-1", "onibus"), vehicle("brt-1", "brt")], 0, 0);
  return trafficLayers({
    colors,
    colorVersion: 1,
    dataVersion: 1,
    frame: 1,
    zoom: 11,
    line: null,
    selected: null,
    layers: new Set(layers),
    cells: [],
    busLines,
    motion,
    metro: new MetroFrame(),
    vehicleScale: 1,
    carScale: 1,
    carWidth: 1,
    ...extra,
  }).map((layer) => layer.id);
}

describe("trafficLayers gating", () => {
  it("draws bus and BRT vehicles on their own layers", () => {
    expect(ids(["onibus"])).toEqual(["vehicles-onibus-dots"]);
    expect(ids(["brt"])).toEqual(["vehicles-brt-dots"]);
  });

  it("draws the faint network only with trajetos, and congestion only with lentidao", () => {
    expect(ids(["trajetos"])).toEqual(["bus-lines"]);
    expect(ids(["lentidao"])).toEqual(["cells"]);
    expect(ids([])).toEqual([]);
  });

  it("draws a picked line's path whatever trajetos says", () => {
    expect(ids([], { line: "474" })).toEqual(["bus-lines"]);
  });

  it("draws the regions only when their layer is on, under everything else", () => {
    const regions = ["regions-fill", "regions-borders", "regions-labels"];
    expect(ids(["onibus", "trajetos"])).not.toEqual(expect.arrayContaining(["regions-fill"]));
    expect(ids(["regioes"])).toEqual(regions);
    expect(ids(["onibus", "regioes"])).toEqual([...regions, "vehicles-onibus-dots"]);
    // The regional agents already name their regions.
    expect(ids(["regioes", "agentes"])).toEqual(["regions-fill", "regions-borders"]);
  });

  it("names the regions over the lines, still under the vehicles", () => {
    expect(ids(["onibus", "trajetos", "regioes"])).toEqual([
      "regions-fill",
      "regions-borders",
      "bus-lines",
      "regions-labels",
      "vehicles-onibus-dots",
    ]);
  });

  it("steps the network and congestion back while a trip is drawn", () => {
    expect(ids(["onibus", "trajetos", "lentidao"], { trip: true, line: "474" })).toEqual([
      "vehicles-onibus-dots",
    ]);
  });

  it("rings the selected vehicle", () => {
    expect(ids(["onibus"], { selected: "bus-1" })).toEqual([
      "selected-halo",
      "vehicles-onibus-dots",
    ]);
  });

  it("knows each vehicle's mode, for the agents that ride them", () => {
    const motion = new VehicleMotion();
    motion.update([vehicle("bus-1", "onibus"), vehicle("brt-1", "brt")], 0, 0);
    expect(motion.modeOf("bus-1")).toBe("onibus");
    expect(motion.modeOf("brt-1")).toBe("brt");
    expect(motion.modeOf("L1-I3")).toBeUndefined();
  });
});
