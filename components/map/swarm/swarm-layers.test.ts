import type { PickingInfo } from "@deck.gl/core";
import { describe, expect, it } from "vitest";
import { buildSwarm } from "@/lib/swarm/build-swarm";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import type { MapFrame } from "../frame";
import type { MapColors } from "../map-style";
import { swarmLayers, swarmTooltip } from "./swarm-layers";

const gray = [128, 128, 128] as [number, number, number];
const colors = new Proxy({}, { get: () => gray }) as MapColors;

function frame(zoom: number, reducedMotion = false): MapFrame {
  return {
    timeMs: 1234,
    zoom,
    bearing: 20,
    pitch: 55,
    reducedMotion,
    colors,
    vehiclePosition: () => undefined,
  };
}

function city(): TrafficSnapshot {
  const vehicles: Vehicle[] = [];
  let seed = 3;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 1200; i++) {
    vehicles.push({
      id: `V${i}`,
      mode: "onibus",
      routeId: null,
      line: String(100 + Math.floor(random() * 120)),
      lineName: null,
      direction: random() < 0.5 ? 0 : 1,
      lng: -43.5 + random() * 0.35,
      lat: -22.98 + random() * 0.12,
      speedKmh: random() * 40,
      bearing: 0,
      timestamp: 1000,
    });
  }
  return { source: "smtr-gtfs-rt", fetchedAt: 1000, vehicles, cells: [] };
}

describe("swarmLayers", () => {
  const swarm = buildSwarm(city());

  it("names every layer swarm-*, and caps the vehicle helpers", () => {
    for (const zoom of [10.6, 12.5, 15]) {
      const layers = swarmLayers(swarm, frame(zoom));
      expect(layers.length).toBeGreaterThan(3);
      for (const layer of layers) expect(layer.id.startsWith("swarm-")).toBe(true);
      const helpers = layers.find((layer) => layer.id === "swarm-agents-veiculo");
      expect((helpers?.props.data as unknown[] | undefined)?.length ?? 0).toBeLessThanOrEqual(150);
    }
  });

  it("unfolds the tree as the camera comes down, with stable data arrays", () => {
    const data = (zoom: number, level: string) =>
      (swarmLayers(swarm, frame(zoom)).find((layer) => layer.id === `swarm-agents-${level}`)?.props
        .data ?? []) as unknown[];
    expect(data(11, "rota")).toBe(data(11.2, "rota"));
    const awake = swarm.agents.filter((agent) => agent.level === "linha" && agent.awake);
    const critical = awake.filter((agent) => agent.state === "critico");
    // City-wide: regions, corridors and critical lines, no vehicle helpers.
    expect(data(10.6, "linha").length).toBe(critical.length);
    expect(data(10.6, "veiculo").length).toBe(0);
    expect(data(10.6, "regional").length).toBe(5);
    expect(data(12.5, "linha").length).toBe(awake.length);
    expect(data(15, "linha").length).toBeGreaterThan(awake.length);
  });

  it("describes an agent and a message in its tooltip", () => {
    const layers = swarmLayers(swarm, frame(12));
    const regional = layers.find((layer) => layer.id === "swarm-agents-regional");
    const node = ((regional?.props.data ?? []) as unknown[])[0];
    const tip = swarmTooltip({ layer: regional, object: node } as unknown as PickingInfo);
    expect(tip?.text).toContain("Agente regional");
    expect(tip?.text).toContain("Autor: regra (sem modelo)");
    const packets = layers.find((layer) => layer.id === "swarm-messages");
    const packet = ((packets?.props.data ?? []) as unknown[])[0];
    if (packet) {
      const message = swarmTooltip({ layer: packets, object: packet } as unknown as PickingInfo);
      expect(message?.text).toMatch(/^(Relatório|Consulta|Diretiva) · /);
    }
    expect(
      swarmTooltip({ layer: { id: "cells" }, object: {} } as unknown as PickingInfo),
    ).toBeNull();
  });
});
