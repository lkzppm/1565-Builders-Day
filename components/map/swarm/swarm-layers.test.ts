import type { PickingInfo } from "@deck.gl/core";
import { describe, expect, it } from "vitest";
import { buildSwarm } from "@/lib/swarm/build-swarm";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import type { MapFrame } from "../frame";
import type { MapColors } from "../map-style";
import { pickedAgentId, swarmLayers, swarmTooltip } from "./swarm-layers";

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

type Drawn = { agent: { id: string } };
const ids = (layers: ReturnType<typeof swarmLayers>, id: string) =>
  ((layers.find((layer) => layer.id === id)?.props.data ?? []) as Drawn[]).map(
    (node) => node.agent.id,
  );

describe("pickedAgentId", () => {
  const swarm = buildSwarm(city());

  it("names the agent under a character, the sender of a message, and nothing else", () => {
    const layers = swarmLayers(swarm, frame(12));
    const regional = layers.find((layer) => layer.id === "swarm-agents-regional");
    const node = ((regional?.props.data ?? []) as Drawn[])[0];
    expect(pickedAgentId({ layer: regional, object: node } as unknown as PickingInfo)).toBe(
      node.agent.id,
    );
    const packets = layers.find((layer) => layer.id === "swarm-messages");
    const packet = ((packets?.props.data ?? []) as { from: Drawn }[])[0];
    if (packet) {
      expect(pickedAgentId({ layer: packets, object: packet } as unknown as PickingInfo)).toBe(
        packet.from.agent.id,
      );
    }
    const vehicle = { layer: { id: "vehicles-onibus" }, object: { id: "V1" } };
    expect(pickedAgentId(vehicle as unknown as PickingInfo)).toBeNull();
    expect(pickedAgentId({ layer: regional, object: null } as unknown as PickingInfo)).toBeNull();
  });
});

describe("swarmLayers with a lit branch", () => {
  const snapshot = city();
  const swarm = buildSwarm(snapshot);
  // A line the city-wide band does not draw (not an awake critical one), with vehicle helpers.
  const line = swarm.agents.find(
    (agent) =>
      agent.level === "linha" &&
      !(agent.awake && agent.state === "critico") &&
      swarm.agents.some((child) => child.parent === agent.id && !child.awake),
  );

  it("draws the lineage and the children even where the zoom band leaves them out", () => {
    expect(line).toBeDefined();
    if (!line) return;
    const far = swarmLayers(swarm, frame(10.6));
    expect(ids(far, "swarm-agents-linha")).not.toContain(line.id);
    expect(ids(far, "swarm-agents-veiculo")).toHaveLength(0);

    // Reduced motion: the branch shows at once instead of fading in.
    const lit = swarmLayers(swarm, frame(10.6, true), line.id);
    expect(ids(lit, "swarm-agents-lit-linha")).toEqual([line.id]);
    const corridor = swarm.agents.find((agent) => agent.id === line.parent);
    expect(ids(lit, "swarm-agents-lit-rota")).toEqual([corridor?.id]);
    expect(ids(lit, "swarm-agents-lit-regional")).toEqual([corridor?.parent]);
    const children = swarm.agents.filter((agent) => agent.parent === line.id);
    const drawn = ids(lit, "swarm-agents-lit-veiculo");
    expect(drawn.length).toBe(Math.min(80, children.length));
    // Sleeping helpers too, which no band draws.
    const sleeping = new Set(children.filter((agent) => !agent.awake).map((agent) => agent.id));
    expect(drawn.some((id) => sleeping.has(id))).toBe(true);
    // The lineage is always named, the line included, though city-wide only regions are.
    expect(ids(lit, "swarm-labels-lit")).toEqual(
      expect.arrayContaining([corridor?.parent, corridor?.id, line.id]),
    );
    // The rest of the tree dims; the lit links run along the lineage and to the children.
    expect(lit.find((layer) => layer.id === "swarm-agents-regional")?.props.opacity).toBeLessThan(
      1,
    );
    const links = lit.find((layer) => layer.id === "swarm-links-lit")?.props.data as unknown[];
    expect(links.length).toBe(2 + drawn.length);
    expect(lit.some((layer) => layer.id === "swarm-focus-halo")).toBe(true);
    for (const layer of lit) expect(layer.id.startsWith("swarm-")).toBe(true);
  });

  it("keeps the lit data stable across frames and finds the branch again in a new swarm", () => {
    if (!line) return;
    const a = swarmLayers(swarm, frame(12.5, true), line.id);
    const b = swarmLayers(swarm, frame(12.6, true), line.id);
    const data = (layers: typeof a) =>
      layers.find((layer) => layer.id === "swarm-agents-lit-linha")?.props.data;
    expect(data(a)).toBe(data(b));
    const next = buildSwarm(snapshot);
    expect(ids(swarmLayers(next, frame(12.5, true), line.id), "swarm-agents-lit-linha")).toEqual([
      line.id,
    ]);
  });

  it("fades the branch in and out instead of popping", () => {
    if (!line) return;
    const camera = frame(12.5);
    const at = (ms: number, id: string | null) => {
      camera.timeMs = ms;
      const layers = swarmLayers(swarm, camera, id);
      return {
        lit: layers.find((layer) => layer.id === "swarm-agents-lit-linha")?.props.opacity,
        rest: layers.find((layer) => layer.id === "swarm-links")?.props.opacity,
      };
    };
    at(1000, line.id);
    const mid = at(1100, line.id);
    expect(mid.lit).toBeGreaterThan(0);
    expect(mid.lit).toBeLessThan(1);
    expect(mid.rest).toBeLessThan(1);
    expect(mid.rest).toBeGreaterThan(0.3);
    at(1200, line.id);
    const settled = at(1250, line.id);
    expect(settled.lit).toBe(1);
    expect(settled.rest).toBeCloseTo(0.3);
    // Let go: still drawn, fading, then gone with the tree back to full strength.
    const leaving = at(1350, null);
    expect(leaving.lit).toBeGreaterThan(0);
    expect(leaving.lit).toBeLessThan(1);
    at(1450, null);
    expect(at(1550, null)).toEqual({ lit: undefined, rest: 1 });
  });

  it("lights nothing for an agent the swarm does not have", () => {
    const layers = swarmLayers(swarm, frame(12), "linha:nao-existe");
    expect(layers.some((layer) => layer.id.includes("-lit") || layer.id.includes("focus"))).toBe(
      false,
    );
    for (const layer of layers) expect(layer.props.opacity).toBe(1);
  });
});
