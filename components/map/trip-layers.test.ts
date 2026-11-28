import { describe, expect, it } from "vitest";
import type { Opcao, Perna, Place } from "@/lib/cidadao/types";
import type { MapColors } from "./map-style";
import { rideColor, tripLayerCache, tripLayers, walkDots } from "./trip-layers";

const colors = new Proxy(
  {},
  {
    get: (_, key) =>
      key === "brtLine" ? [2, 2, 2] : key === "busLinePicked" ? [1, 1, 1] : [9, 9, 9],
  },
) as MapColors;

const leg = (
  tipo: Perna["tipo"],
  tracado: [number, number][],
  extra: Partial<Perna> = {},
): Perna => ({
  tipo,
  de: "",
  de_nome: "",
  para: "",
  para_nome: "",
  inicio: "",
  fim: "",
  duracao_s: 60,
  tracado,
  ...extra,
});

const trip: Opcao = {
  chegada: "",
  chegada_s: 0,
  duracao_s: 2000,
  espera_s: 0,
  embarcado_s: 0,
  caminhada_s: 0,
  baldeacoes: 0,
  linhas: ["474"],
  observado: true,
  confianca: "media",
  explicacao: "",
  alertas: [],
  pernas: [
    leg("a_pe", [
      [-43.191, -22.9],
      [-43.19, -22.9],
    ]),
    leg(
      "onibus",
      [
        [-43.19, -22.9],
        [-43.185, -22.94],
        [-43.18, -22.97],
      ],
      { servico: "474", modo: "onibus" },
    ),
    leg("a_pe", [
      [-43.18, -22.97],
      [-43.18, -22.971],
    ]),
    // No geometry: skipped, not drawn as a stray line.
    leg("onibus", [], { servico: "415", modo: "brt" }),
  ],
};

const origin: Place = {
  lng: -43.191,
  lat: -22.9,
  label: "Minha localização",
  source: "gps",
  accuracyM: 30,
  at: 0,
};
const destination: Place = {
  lng: -43.18,
  lat: -22.971,
  label: "Copacabana",
  source: "typed",
  at: 0,
};

describe("walkDots", () => {
  it("spaces dots evenly and keeps both ends", () => {
    const from = { lng: -43.2, lat: -22.9 };
    const to = { lng: -43.2, lat: -22.9 + 100 / 111_320 };
    const dots = walkDots(from, to, 25);
    expect(dots).toHaveLength(5);
    expect(dots[0].position).toEqual([from.lng, from.lat]);
    expect(dots.at(-1)?.position[1]).toBeCloseTo(to.lat, 9);
  });

  it("draws a single pair for a walk shorter than one step", () => {
    expect(walkDots({ lng: 0, lat: 0 }, { lng: 0, lat: 0 }, 25)).toHaveLength(2);
  });
});

describe("tripLayers", () => {
  const build = (input: Partial<Parameters<typeof tripLayers>[0]>) =>
    tripLayers({ origin: null, destination: null, trip: null, colors, zoom: 14, ...input });
  const ids = (input: Partial<Parameters<typeof tripLayers>[0]>) => {
    const { beneath, above } = build(input);
    return { beneath: beneath.map((layer) => layer.id), above: above.map((layer) => layer.id) };
  };

  it("draws nothing without inputs", () => {
    expect(ids({})).toEqual({ beneath: [], above: [] });
  });

  it("draws the trip under the vehicles and the person over them", () => {
    expect(ids({ origin, destination, trip })).toEqual({
      beneath: ["trip-walk", "trip-ride-casing", "trip-ride", "trip-stops"],
      above: ["trip-destination", "origin-accuracy", "origin-halo", "origin"],
    });
  });

  it("draws only the legs that carry a path, with a stop at each end of a ride", () => {
    const { beneath } = build({ trip });
    const data = (id: string) => beneath.find((layer) => layer.id === id)?.props.data as unknown[];
    expect(data("trip-ride")).toHaveLength(1);
    expect(data("trip-stops")).toHaveLength(2);
  });

  it("leaves the accuracy ring out for a spot marked by hand", () => {
    const manual: Place = { ...origin, source: "map", accuracyM: undefined };
    expect(ids({ origin: manual }).above).toEqual(["origin-halo", "origin"]);
  });

  it("caps the accuracy ring", () => {
    const [ring] = build({ origin: { ...origin, accuracyM: 5000 } }).above;
    expect((ring.props as unknown as { getRadius: number }).getRadius).toBe(400);
  });

  it("colors each ride by its mode", () => {
    expect(rideColor(colors, "brt")).toEqual([2, 2, 2]);
    expect(rideColor(colors, "onibus")).toEqual([1, 1, 1]);
    // A metro ride takes its own line's color; the proxy returns [9, 9, 9] for "L1".
    expect(rideColor(colors, "metro", "L1")).toEqual([9, 9, 9]);
  });
});

describe("tripLayerCache", () => {
  it("hands back the same layers until an input changes", () => {
    const cached = tripLayerCache();
    const input = { origin, destination, trip, colors, colorVersion: 1, zoom: 14.2 };
    const first = cached(input);
    expect(cached({ ...input, zoom: 14.8 })).toBe(first);
    expect(cached({ ...input, zoom: 15.1 })).not.toBe(first);
    expect(cached({ ...input, zoom: 15.1, colorVersion: 2 }).beneath).toHaveLength(4);
  });
});
