import { describe, expect, it } from "vitest";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import { BUNCH_M, buildSwarm, regionOf } from "./build-swarm";

// About 100 m of latitude.
const STEP = 0.0009;

function vehicle(
  id: string,
  line: string | null,
  lng: number,
  lat: number,
  extra: Partial<Vehicle> = {},
): Vehicle {
  return {
    id,
    mode: "onibus",
    routeId: null,
    line,
    lineName: null,
    direction: 0,
    lng,
    lat,
    speedKmh: 30,
    bearing: 0,
    timestamp: 1000,
    ...extra,
  };
}

const snapshot = (vehicles: Vehicle[], fetchedAt = 1000): TrafficSnapshot => ({
  source: "smtr-gtfs-rt",
  fetchedAt,
  vehicles,
  cells: [],
});

// Madureira, in the Zona Norte: three lines share one grid square.
const MADUREIRA = { lng: -43.339, lat: -22.874 };

function corridor(): Vehicle[] {
  const { lng, lat } = MADUREIRA;
  return [
    // 474: two vehicles 100 m apart, same direction, moving: a bunch.
    vehicle("A1", "474", lng, lat),
    vehicle("A2", "474", lng, lat + STEP),
    // 474 also has a third vehicle far away, so half of it is in the bunch.
    vehicle("A3", "474", lng + 0.05, lat - 0.05),
    // 383: moving, spread out.
    vehicle("B1", "383", lng + STEP * 2, lat),
    vehicle("B2", "383", lng + 0.03, lat + 0.02),
    // 621: stopped.
    vehicle("C1", "621", lng - STEP * 2, lat, { speedKmh: 0 }),
    // No known line: no agent.
    vehicle("X1", null, lng, lat),
  ];
}

describe("buildSwarm", () => {
  it("builds the four levels with engine-style ids and parents", () => {
    const swarm = buildSwarm(snapshot(corridor()));
    const ids = swarm.agents.map((agent) => agent.id);
    expect(ids).toContain("onibus:A1");
    expect(ids).toContain("linha:474");
    expect(ids).not.toContain("onibus:X1");
    expect(ids.filter((id) => id.startsWith("regional:"))).toHaveLength(5);
    const byId = new Map(swarm.agents.map((agent) => [agent.id, agent]));
    for (const agent of swarm.agents) {
      if (agent.level === "regional") expect(agent.parent).toBeNull();
      else expect(byId.has(agent.parent as string)).toBe(true);
      expect(agent.author).toBe("regra");
    }
    const line = byId.get("linha:474");
    const stretch = byId.get(line?.parent as string);
    expect(stretch?.level).toBe("rota");
    expect(stretch?.label).toBe("Corredor Madureira");
    expect(stretch?.parent).toBe("regional:zona-norte");
    expect(swarm.tick).toBe(1000);
  });

  it("finds a bunch and puts the line in attention, with a place in the summary", () => {
    const swarm = buildSwarm(snapshot(corridor()));
    const line = swarm.agents.find((agent) => agent.id === "linha:474");
    expect(line?.state).toBe("critico"); // two of three vehicles bunched: half or more
    expect(line?.awake).toBe(true);
    expect(line?.summary).toBe("474: comboio de 2 veículos perto de Madureira");
    const a1 = swarm.agents.find((agent) => agent.id === "onibus:A1");
    expect(a1?.awake).toBe(true);
    expect(a1?.state).toBe("atencao");
    expect(a1?.summary).toContain("comboio com A2");
    // B1 is alone in its line: asleep.
    expect(swarm.agents.find((agent) => agent.id === "onibus:B1")?.awake).toBe(false);
  });

  it("does not call two stopped vehicles a bunch, nor opposite directions", () => {
    const { lng, lat } = MADUREIRA;
    const swarm = buildSwarm(
      snapshot([
        vehicle("S1", "100", lng, lat, { speedKmh: 0 }),
        vehicle("S2", "100", lng, lat + STEP, { speedKmh: 1 }),
        vehicle("D1", "200", lng, lat),
        vehicle("D2", "200", lng, lat + STEP, { direction: 1 }),
      ]),
    );
    expect(swarm.agents.find((agent) => agent.id === "linha:100")?.state).toBe("ok");
    expect(swarm.agents.find((agent) => agent.id === "linha:200")?.state).toBe("ok");
  });

  it("wakes a vehicle stopped in two readings in the same place", () => {
    const { lng, lat } = MADUREIRA;
    const first = snapshot([vehicle("C1", "621", lng, lat, { speedKmh: 0 })], 1000);
    const second = snapshot(
      [vehicle("C1", "621", lng + 0.0001, lat, { speedKmh: 1, timestamp: 1015 })],
      1020,
    );
    const alone = buildSwarm(second);
    expect(alone.agents.find((agent) => agent.id === "onibus:C1")?.awake).toBe(false);
    // A reading is not its own predecessor, and a repeated fix is not a second one.
    expect(buildSwarm(second, second).agents.find((agent) => agent.id === "onibus:C1")?.awake).toBe(
      false,
    );
    const repeated = snapshot([{ ...second.vehicles[0], timestamp: 1000 }], 1020);
    expect(
      buildSwarm(repeated, first).agents.find((agent) => agent.id === "onibus:C1")?.awake,
    ).toBe(false);
    const swarm = buildSwarm(second, first);
    const agent = swarm.agents.find((item) => item.id === "onibus:C1");
    expect(agent?.awake).toBe(true);
    expect(agent?.summary).toContain("Parado");
    expect(swarm.messages).toContainEqual(
      expect.objectContaining({ kind: "relatorio", from: "onibus:C1", to: "linha:621" }),
    );
  });

  it("calls a line slow on its median speed with three vehicles or more", () => {
    const { lng, lat } = MADUREIRA;
    const slow = [0, 1, 2].map((i) =>
      vehicle(`S${i}`, "777", lng + i * 0.01, lat, { speedKmh: 5, direction: i }),
    );
    const swarm = buildSwarm(snapshot(slow));
    const line = swarm.agents.find((agent) => agent.id === "linha:777");
    expect(line?.state).toBe("atencao");
    expect(line?.summary).toContain("linha lenta");
  });

  it("sends reports up and a query down to the worst child", () => {
    const swarm = buildSwarm(snapshot(corridor()));
    const report = swarm.messages.find(
      (message) => message.kind === "relatorio" && message.from === "linha:474",
    );
    expect(report?.text).toBe("474: comboio de 2 veículos perto de Madureira");
    const query = swarm.messages.find(
      (message) => message.kind === "consulta" && message.from === "linha:474",
    );
    expect(query?.to).toMatch(/^onibus:A[12]$/);
    expect(query?.text).toContain("Comboio com");
    // The bunch gets a hold directive for the vehicle at the back (bearing 0 is north: A1 is
    // south of A2), said to be a rule's suggestion that never reaches the operation.
    const hold = swarm.messages.find((message) => message.kind === "diretiva");
    expect(hold).toMatchObject({ from: "linha:474", to: "onibus:A1" });
    expect(hold?.text).toContain("não enviada à operação");
    // Every message links two agents of the tree, one level apart.
    const byId = new Map(swarm.agents.map((agent) => [agent.id, agent]));
    for (const message of swarm.messages) {
      const from = byId.get(message.from);
      const to = byId.get(message.to);
      expect(from && to).toBeTruthy();
      if (message.kind === "relatorio") expect(from?.parent).toBe(message.to);
      else expect(to?.parent).toBe(message.from);
    }
    // Most severe first.
    const order = { critico: 2, atencao: 1, ok: 0 };
    for (let i = 1; i < swarm.messages.length; i++) {
      expect(order[swarm.messages[i - 1].state]).toBeGreaterThanOrEqual(
        order[swarm.messages[i].state],
      );
    }
  });

  it("keeps metro trains as estimates: always ok, never awake", () => {
    const { lng, lat } = MADUREIRA;
    const trains = [0, 1, 2].map((i) =>
      vehicle(`L1-${i}`, "L1", lng + i * 0.0005, lat, {
        mode: "metro",
        estimated: true,
        speedKmh: 0,
      }),
    );
    const swarm = buildSwarm(snapshot([...corridor(), ...trains]), snapshot(trains));
    const train = swarm.agents.find((agent) => agent.id === "metro:L1-0");
    expect(train?.parent).toBe("linha:L1");
    expect(train?.state).toBe("ok");
    expect(train?.awake).toBe(false);
    expect(train?.summary).toBe("posição estimada pela grade horária");
    const line = swarm.agents.find((agent) => agent.id === "linha:L1");
    expect(line?.state).toBe("ok");
    expect(line?.awake).toBe(false);
    expect(swarm.messages.some((message) => message.to.startsWith("metro:"))).toBe(false);
  });

  it("keeps a whole tree when no corridor exists", () => {
    const swarm = buildSwarm(snapshot([vehicle("Z1", "999", -43.18, -22.97)]));
    const line = swarm.agents.find((agent) => agent.id === "linha:999");
    const stretch = swarm.agents.find((agent) => agent.id === line?.parent);
    expect(stretch?.level).toBe("rota");
    expect(stretch?.parent).toBe("regional:zona-sul");
  });

  it("is deterministic whatever the input order, and fast on a city-sized reading", () => {
    const vehicles: Vehicle[] = [];
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 1700; i++) {
      vehicles.push(
        vehicle(
          `V${i}`,
          String(100 + Math.floor(random() * 300)),
          -43.7 + random() * 0.6,
          -23.0 + random() * 0.2,
          {
            speedKmh: random() * 50,
            direction: random() < 0.5 ? 0 : 1,
          },
        ),
      );
    }
    const previous = snapshot(
      vehicles.map((item) => ({ ...item, speedKmh: item.speedKmh / 10, timestamp: 980 })),
      980,
    );
    const one = buildSwarm(snapshot(vehicles), previous);
    const two = buildSwarm(snapshot([...vehicles].reverse()), previous);
    expect(two).toEqual(one);
    const start = performance.now();
    for (let i = 0; i < 5; i++) buildSwarm(snapshot(vehicles), previous);
    // About 4 ms on a laptop; the margin is for a loaded CI runner.
    expect((performance.now() - start) / 5).toBeLessThan(50);
  });

  it("attaches the evidence to the line: one finding per bunch, then its slowness", () => {
    const swarm = buildSwarm(snapshot(corridor()));
    const line = swarm.agents.find((agent) => agent.id === "linha:474");
    expect(BUNCH_M).toBe(400);
    expect(line?.findings).toEqual([
      {
        kind: "comboio",
        place: "Madureira",
        lng: expect.any(Number),
        lat: expect.any(Number),
        vehicles: ["A1", "A2"],
      },
    ]);
    // Vehicles and quiet lines carry no key at all.
    expect(swarm.agents.find((agent) => agent.id === "onibus:A1")).not.toHaveProperty("findings");
    expect(swarm.agents.find((agent) => agent.id === "linha:383")).not.toHaveProperty("findings");

    const { lng, lat } = MADUREIRA;
    const slow = buildSwarm(
      snapshot(
        [0, 1, 2].map((i) =>
          vehicle(`S${i}`, "777", lng + i * 0.01, lat, { speedKmh: 4 + i, direction: i }),
        ),
      ),
    );
    expect(slow.agents.find((agent) => agent.id === "linha:777")?.findings).toEqual([
      { kind: "linha_lenta", medianKmh: 5, vehicles: 3 },
    ]);
  });

  it("orders a line's bunches biggest first", () => {
    const { lng, lat } = MADUREIRA;
    const swarm = buildSwarm(
      snapshot([
        vehicle("P1", "500", lng, lat),
        vehicle("P2", "500", lng, lat + STEP),
        vehicle("Q1", "500", lng + 0.05, lat),
        vehicle("Q2", "500", lng + 0.05, lat + STEP),
        vehicle("Q3", "500", lng + 0.05, lat + STEP * 2),
      ]),
    );
    const findings = swarm.agents.find((agent) => agent.id === "linha:500")?.findings ?? [];
    expect(findings.map((finding) => finding.kind === "comboio" && finding.vehicles)).toEqual([
      ["Q1", "Q2", "Q3"],
      ["P1", "P2"],
    ]);
  });

  it("attaches a slow corridor's numbers, lines and bounds", () => {
    const vehicles = corridor().map((item) => (item.id === "B1" ? { ...item, speedKmh: 5 } : item));
    const swarm = buildSwarm(snapshot(vehicles));
    const stretch = swarm.agents.find((agent) => agent.label === "Corredor Madureira");
    const inside = vehicles.filter((item) => ["A1", "A2", "B1", "C1"].includes(item.id));
    expect(stretch?.state).toBe("atencao");
    expect(stretch?.findings).toEqual([
      {
        kind: "corredor_lento",
        share: 0.5,
        slow: 2,
        vehicles: 4,
        lines: 3,
        slowLines: ["383", "621"],
        bounds: [
          Math.min(...inside.map((item) => item.lng)),
          Math.min(...inside.map((item) => item.lat)),
          Math.max(...inside.map((item) => item.lng)),
          Math.max(...inside.map((item) => item.lat)),
        ],
      },
    ]);
    // Its region counts it.
    expect(swarm.agents.find((agent) => agent.id === "regional:zona-norte")?.findings).toEqual([
      { kind: "regiao", corridors: 1, critical: 0, attention: 1, alertLines: 1 },
    ]);
    // A flowing corridor has no finding.
    const calm = buildSwarm(snapshot(corridor()));
    expect(calm.agents.find((agent) => agent.label === "Corredor Madureira")).not.toHaveProperty(
      "findings",
    );
  });

  it("mirrors the engine's region rules", () => {
    expect(regionOf(-22.906, -43.181)).toBe("centro");
    expect(regionOf(-22.971, -43.186)).toBe("zona-sul");
    expect(regionOf(-22.874, -43.339)).toBe("zona-norte");
    expect(regionOf(-23.0, -43.365)).toBe("barra-jacarepagua");
    expect(regionOf(-22.902, -43.56)).toBe("zona-oeste");
  });
});
