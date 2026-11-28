import { describe, expect, it } from "vitest";
import { nearby } from "./nearby";
import { EAST, line, NOW, place, reading, vehicle, WEST } from "./test-fixtures";

describe("nearby", () => {
  const busLines = [
    ...line("100", EAST, WEST),
    ...line("200", [
      [0, 400],
      [6000, 400],
    ]),
  ];

  it("lists the next vehicle per line and direction within 150 m, soonest first", () => {
    const snapshot = reading([
      vehicle("leste", "100", 1000, 10, { bearing: 90 }),
      vehicle("oeste", "100", 3500, -10, { bearing: 270 }),
      vehicle("longe", "200", 2000, 400, { bearing: 90 }),
    ]);
    const list = nearby(place(3000, 50), NOW, { snapshot, previous: null, busLines });
    expect(list.map((item) => item.id_veiculo)).toEqual(["oeste", "leste"]);
    expect(list[0]).toMatchObject({
      linha: "100",
      modo: "onibus",
      metodo: "tracado-velocidade-v0",
      feita_em: NOW,
    });
    expect(list[0].metros).toBe(50);
    // 500 m at 20 km/h.
    expect(list[0].chegada - NOW).toBeCloseTo(90, 0);
    expect(list[1].chegada - NOW).toBeCloseTo(360, 0);
  });

  it("leaves out vehicles over 30 minutes away or of no direction", () => {
    const snapshot = reading([
      vehicle("passou", "100", 3500, 10, { bearing: 90 }),
      vehicle("devagar", "100", 0, 10, { bearing: 90, speedKmh: 1 }),
      vehicle("sem-rumo", "100", 2000, 10, { bearing: null }),
    ]);
    // 3000 m at the 8 km/h floor is 22.5 min: inside the horizon. Move the place to 5800 m.
    const list = nearby(place(5800, 50), NOW, { snapshot, previous: null, busLines });
    // "passou" is upstream of 5800 m eastbound, and the next westbound once it turns at 6000 m.
    expect(list.map((item) => item.id_veiculo)).toEqual(["passou", "passou"]);
  });

  it("is empty before the paths load", () => {
    expect(
      nearby(place(3000, 50), NOW, { snapshot: reading([]), previous: null, busLines: null }),
    ).toEqual([]);
  });
});
