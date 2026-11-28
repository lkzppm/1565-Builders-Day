import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type BusLine, type BusLinePath, decodeBusLines } from "@/lib/traffic/bus-lines";
import type { TrafficSnapshot, Vehicle, VehicleMode } from "@/lib/traffic/types";
import { lineCatalogBuildCount } from "./catalog";
import { buildSearchIndex } from "./index";

function busLine(
  line: string,
  name: string,
  mode: "onibus" | "brt",
  ...paths: [number, number][][]
): BusLinePath[] {
  const item: BusLine = { line, name, mode, paths };
  return paths.map((path) => ({ line: item, path }));
}

let nextId = 0;
function vehicle(
  line: string,
  mode: VehicleMode,
  lng: number,
  lat: number,
  extra: Partial<Vehicle> = {},
): Vehicle {
  return {
    id: `v${nextId++}`,
    mode,
    routeId: null,
    line,
    lineName: null,
    direction: 0,
    lng,
    lat,
    speedKmh: 20,
    bearing: null,
    timestamp: 0,
    ...extra,
  };
}

const snapshot = (vehicles: Vehicle[]): TrafficSnapshot => ({
  source: "smtr-gtfs-rt",
  fetchedAt: 0,
  vehicles,
  cells: [],
});

// Copacabana to Centro along the shore, roughly; and one line far west in Campo Grande.
const LINES: BusLinePath[] = [
  ...busLine(
    "474",
    "Jacaré - Copacabana",
    "onibus",
    [
      [-43.186, -22.971],
      [-43.18, -22.95],
      [-43.176, -22.92],
    ],
    [
      [-43.176, -22.92],
      [-43.186, -22.971],
    ],
  ),
  ...busLine("4740", "Teste - Centro", "onibus", [
    [-43.18, -22.9],
    [-43.17, -22.9],
  ]),
  ...busLine("1474", "Outra - Leme", "onibus", [
    [-43.17, -22.96],
    [-43.168, -22.962],
  ]),
  ...busLine("006", "Silvestre - Castelo", "onibus", [
    [-43.19, -22.94],
    [-43.18, -22.91],
  ]),
  ...busLine("847", "Campo Grande - Santa Cruz", "onibus", [
    [-43.56, -22.902],
    [-43.6, -22.91],
  ]),
  ...busLine("22", "Terminal Alvorada - Terminal Jardim Oceânico", "brt", [
    [-43.366, -23.0],
    [-43.311, -23.007],
  ]),
];

describe("buildSearchIndex", () => {
  it("ignores accents and case", () => {
    const index = buildSearchIndex({ snapshot: null, busLines: LINES });
    expect(index.search("maracana")[0].title).toBe("Maracanã");
    expect(index.search("SAO CRISTOVAO")[0].title).toBe("São Cristóvão");
    expect(index.search("sao cris").map((r) => r.title)).toContain("Feira de São Cristóvão");
    // Every token has to match.
    expect(index.search("copacabana zzz")).toEqual([]);
  });

  it("puts lines first for a number: exact, then prefix, then the rest", () => {
    const index = buildSearchIndex({ snapshot: null, busLines: LINES });
    expect(index.search("474").map((r) => r.title)).toEqual(["474", "4740", "1474"]);
    // Leading zeros are optional.
    expect(index.search("6")[0].id).toBe("linha:006");
  });

  it("breaks ties by vehicles now", () => {
    const index = buildSearchIndex({
      snapshot: snapshot([vehicle("4740", "onibus", -43.17, -22.9)]),
      busLines: LINES,
    });
    expect(index.search("47").map((r) => r.title)).toEqual(["4740", "474", "847", "1474"]);
  });

  it("still finds a line with no vehicles, and a line seen only in the reading", () => {
    const index = buildSearchIndex({
      snapshot: snapshot([
        vehicle("SV999", "onibus", -43.2, -22.9, { lineName: "Lá - Cá" }),
        vehicle("SV999", "onibus", -43.21, -22.91),
      ]),
      busLines: LINES,
    });
    const quiet = index.search("847")[0];
    expect(quiet).toMatchObject({ id: "linha:847", vehicles: 0, layers: ["onibus"] });
    expect(quiet.focus).toMatchObject({ kind: "bounds", west: -43.6, east: -43.56 });
    const ghost = index.search("sv999")[0];
    expect(ghost).toMatchObject({ vehicles: 2, subtitle: "Lá ↔ Cá", mode: "onibus" });
    expect(ghost.focus.kind).toBe("bounds");
  });

  it("lists only the reading's lines before the paths load", () => {
    const index = buildSearchIndex({
      snapshot: snapshot([vehicle("474", "onibus", -43.18, -22.95)]),
      busLines: null,
    });
    expect(index.byId("linha:474")?.vehicles).toBe(1);
    expect(index.byId("linha:847")).toBeNull();
  });

  it("labels metro lines as estimated and asks for the metro layer only", () => {
    const index = buildSearchIndex({
      snapshot: snapshot([
        vehicle("L1", "metro", -43.18, -22.9, { estimated: true }),
        vehicle("L1", "metro", -43.19, -22.91, { estimated: true }),
      ]),
      busLines: LINES,
    });
    const first = index.search("linha 1")[0];
    expect(first).toMatchObject({
      id: "metro:L1",
      kind: "metro",
      title: "Linha 1",
      line: "L1",
      mode: "metro",
      estimated: true,
      vehicles: 2,
      layers: ["metro"],
    });
    expect(first.subtitle).toBe("Uruguai ↔ General Osório");
    expect(index.byId("metro:L2")?.vehicles).toBe(0);
    expect(
      index
        .search("metro")
        .slice(0, 3)
        .map((r) => r.id),
    ).toEqual(["metro:L1", "metro:L2", "metro:L4"]);
    // No trains in the reading: the count is unknown, not zero.
    expect(
      buildSearchIndex({ snapshot: null, busLines: LINES }).byId("metro:L1")?.vehicles,
    ).toBeNull();
  });

  it("lists a shared station once, naming both lines", () => {
    const index = buildSearchIndex({ snapshot: null, busLines: LINES });
    const stations = index.search("carioca").filter((r) => r.kind === "estacao");
    expect(stations).toHaveLength(1);
    expect(stations[0]).toMatchObject({
      id: "estacao:carioca",
      subtitle: "Estação · Linhas 1 e 2",
      line: null,
      estimated: false,
      layers: ["metro", "onibus", "brt"],
      focus: { kind: "point", zoom: 15.5 },
    });
    expect(index.byId("estacao:general-osorio-ipanema")?.subtitle).toBe("Estação · Linhas 1 e 4");
  });

  it("focuses a place on a point and asks for the four layers", () => {
    const index = buildSearchIndex({ snapshot: null, busLines: LINES });
    const results = index.search("copacabana");
    expect(results[0]).toMatchObject({
      id: "lugar:copacabana",
      kind: "lugar",
      subtitle: "Bairro · Zona Sul",
      focus: { kind: "point", zoom: 14.5 },
      layers: ["onibus", "brt", "metro", "trajetos"],
    });
    // Then the lines that end there.
    expect(results.map((r) => r.id)).toContain("linha:474");
    expect(index.search("cristo")[0]).toMatchObject({
      subtitle: "Ponto de referência",
      focus: { kind: "point", zoom: 15.5 },
    });
    expect(index.search("corcovado")[0].title).toBe("Cristo Redentor");
    // The neighborhood before the station of the same name.
    expect(
      index
        .search("botafogo")
        .map((r) => r.id)
        .slice(0, 2),
    ).toEqual(["lugar:botafogo", "estacao:botafogo"]);
  });

  it("lists BRT lines for brt", () => {
    const index = buildSearchIndex({ snapshot: null, busLines: LINES });
    expect(index.search("brt")[0]).toMatchObject({ id: "linha:22", mode: "brt", layers: ["brt"] });
  });

  it("finds the lines that pass near a point, not the far ones", () => {
    const index = buildSearchIndex({ snapshot: null, busLines: LINES });
    // On the 474's middle segment, between its points.
    const near = index.near(-43.183, -22.96).map((r) => r.id);
    expect(near).toContain("linha:474");
    expect(near).not.toContain("linha:847");
    expect(index.near(-43.6, -22.91).map((r) => r.id)).toEqual(["linha:847"]);
    // Cardeal Arcoverde station is a few hundred meters from here.
    expect(index.near(-43.1858, -22.9645).map((r) => r.id)).toContain("metro:L1");
  });

  it("suggests the metro, the busiest lines and two places for an empty query", () => {
    const index = buildSearchIndex({
      snapshot: snapshot([
        vehicle("847", "onibus", -43.56, -22.9),
        vehicle("847", "onibus", -43.57, -22.9),
        vehicle("474", "onibus", -43.18, -22.95),
      ]),
      busLines: LINES,
    });
    expect(index.search("", 10).map((r) => r.id)).toEqual([
      "metro:L1",
      "metro:L2",
      "metro:L4",
      "linha:847",
      "linha:474",
      "lugar:centro",
      "lugar:copacabana",
    ]);
    expect(index.search("  ")).toHaveLength(7);
    expect(index.search("", 4)).toHaveLength(4);
  });

  it("reuses the static part when only the reading changes", () => {
    const lines = [...LINES];
    const before = lineCatalogBuildCount();
    const first = buildSearchIndex({ snapshot: null, busLines: lines });
    const second = buildSearchIndex({
      snapshot: snapshot([vehicle("474", "onibus", -43.18, -22.95)]),
      busLines: lines,
    });
    expect(lineCatalogBuildCount() - before).toBe(1);
    expect(second.byId("linha:474")?.vehicles).toBe(1);
    // The same focus object, so the map does not fly again on each reading.
    expect(second.byId("linha:474")?.focus).toBe(first.byId("linha:474")?.focus);
  });

  it("handles the real GTFS lines fast", () => {
    const stored = JSON.parse(
      readFileSync(join(process.cwd(), "public/data/bus-lines.json"), "utf8"),
    );
    const lines = decodeBusLines(stored);
    buildSearchIndex({ snapshot: null, busLines: lines }).near(-43.18, -22.9);
    const vehicles = lines
      .slice(0, 300)
      .map(({ line, path }) => vehicle(line.line, line.mode, ...path[0]));
    const start = performance.now();
    const index = buildSearchIndex({ snapshot: snapshot(vehicles), busLines: lines });
    const rebuild = performance.now() - start;
    expect(rebuild).toBeLessThan(50);
    expect(index.search("474")[0].id).toBe("linha:474");
    expect(index.search("copacabana")[0].id).toBe("lugar:copacabana");
    expect(index.near(-43.18, -22.9).length).toBeGreaterThan(0);
  });
});
