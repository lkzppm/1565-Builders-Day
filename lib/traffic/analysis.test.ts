import { expect, test } from "vitest";
import { cityOverview, lineDetail, lineStatus, slowSpots } from "./analysis";
import { aggregateCells } from "./grid";
import { nearestPlace } from "./places";
import type { TrafficSnapshot, Vehicle } from "./types";

let serial = 0;
function bus(line: string, lng: number, lat: number, speedKmh: number, direction = 0): Vehicle {
  serial += 1;
  return {
    id: `V${serial}`,
    mode: "onibus",
    routeId: null,
    line,
    lineName: `Linha ${line}`,
    direction,
    lng,
    lat,
    speedKmh,
    bearing: null,
    timestamp: 0,
  };
}

function snapshotOf(vehicles: Vehicle[]): TrafficSnapshot {
  return { source: "smtr-gtfs-rt", fetchedAt: 0, vehicles, cells: aggregateCells(vehicles) };
}

// Six buses crawling together in Copacabana, five of line 100 spread out and moving in Bangu.
const jam = [0, 1, 2, 3, 4, 5].map((i) =>
  bus(i < 3 ? "474" : "455", -43.186 + i * 1e-4, -22.971, 3),
);
const flowing = [0, 1, 2, 3, 4].map((i) => bus("100", -43.465 + i * 0.01, -22.875, 40));
const snapshot = snapshotOf([...jam, ...flowing]);

test("names the nearest neighborhood", () => {
  expect(nearestPlace(-43.186, -22.971)).toEqual({ name: "Copacabana", zone: "Zona Sul" });
});

test("overview splits the city by zone", () => {
  const overview = cityOverview(snapshot);
  expect(overview.cidade.veiculos).toBe(11);
  expect(overview.por_zona.find((zone) => zone.zona === "Zona Sul")).toMatchObject({
    veiculos: 6,
    parcela_lenta: 1,
  });
});

test("the slowest spot is the cluster, with its lines", () => {
  const [worst] = slowSpots(snapshot, 3, 4);
  expect(worst.perto_de).toBe("Copacabana");
  expect(worst.linhas.map((item) => item.linha).sort()).toEqual(["455", "474"]);
});

test("ranks lines and ignores ones with too few vehicles", () => {
  expect(lineStatus(snapshot, "mais_lentas", 5).map((row) => row.linha)).toEqual(["100"]);
});

test("counts convoys: same line and direction within 300 m", () => {
  const convoy = snapshotOf([
    bus("629", -43.3, -22.85, 20),
    bus("629", -43.3005, -22.85, 20),
    bus("629", -43.3005, -22.85, 20, 1),
    bus("629", -43.35, -22.85, 20),
  ]);
  expect(lineDetail(convoy, "629")?.pares_em_comboio).toBe(1);
  expect(lineDetail(convoy, "999")).toBeNull();
});
