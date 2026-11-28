import GtfsRealtime from "gtfs-realtime-bindings";
import { expect, test } from "vitest";
import { aggregateCells } from "./grid";
import { decodeVehiclePositions } from "./smtr";
import { speedBand, type Vehicle } from "./types";

const NOW = 1_795_870_500;

function feed(positions: { id: string; lat: number; lng: number; speed: number; age?: number }[]) {
  const { FeedMessage } = GtfsRealtime.transit_realtime;
  return FeedMessage.encode(
    FeedMessage.fromObject({
      header: { gtfsRealtimeVersion: "2.0", timestamp: NOW },
      entity: positions.map((p) => ({
        id: p.id,
        vehicle: {
          trip: { routeId: "O0849AAA0A" },
          position: { latitude: p.lat, longitude: p.lng, speed: p.speed, bearing: 90 },
          timestamp: NOW - (p.age ?? 30),
          vehicle: { id: p.id },
        },
      })),
    }),
  ).finish();
}

test("decodes the feed, converting m/s to km/h", () => {
  const [bus] = decodeVehiclePositions(
    feed([{ id: "A1", lat: -22.906, lng: -43.181, speed: 10 }]),
    "onibus",
    NOW,
  );
  expect(bus).toMatchObject({
    id: "A1",
    mode: "onibus",
    routeId: "O0849AAA0A",
    line: "849",
    speedKmh: 36,
  });
});

test("drops fixes outside Rio and stale fixes", () => {
  const vehicles = decodeVehiclePositions(
    feed([
      { id: "null-island", lat: 0, lng: 0, speed: 5 },
      { id: "stale", lat: -22.906, lng: -43.181, speed: 5, age: 3600 },
      { id: "ok", lat: -22.906, lng: -43.181, speed: 5 },
    ]),
    "brt",
    NOW,
  );
  expect(vehicles.map((v) => v.id)).toEqual(["ok"]);
});

test("aggregates nearby vehicles into one cell", () => {
  const at = (id: string, lng: number, lat: number, speedKmh: number): Vehicle => ({
    id,
    mode: "onibus",
    routeId: null,
    line: null,
    lineName: null,
    direction: null,
    lng,
    lat,
    speedKmh,
    bearing: null,
    timestamp: NOW,
  });
  const cells = aggregateCells([
    at("a", -43.181, -22.906, 4),
    at("b", -43.1811, -22.9061, 20),
    at("far", -43.365, -23.0, 40),
  ]);
  expect(cells).toHaveLength(2);
  const centro = cells.find((cell) => cell.vehicles === 2);
  expect(centro).toMatchObject({ avgSpeedKmh: 12, slowShare: 0.5 });
});

test("speed bands", () => {
  expect([3, 15, 40].map(speedBand)).toEqual(["slow", "medium", "free"]);
});
