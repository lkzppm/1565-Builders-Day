import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";

// A sample reading of the Zona Norte, synthetic and small, for the regional agent's tests and the
// live check. Madureira: four lines crawling through the same square, one of them bunched, one bus
// stopped since the reading before. Penha: three lines flowing. The citizen report is invented.

const STEP = 0.0009; // about 100 m of latitude
const MADUREIRA = { lng: -43.339, lat: -22.874 };
const PENHA = { lng: -43.278, lat: -22.842 };

function bus(
  id: string,
  line: string,
  lng: number,
  lat: number,
  speedKmh: number,
  timestamp: number,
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
    speedKmh,
    bearing: 0,
    timestamp,
  };
}

function fleet(timestamp: number): Vehicle[] {
  const m = MADUREIRA;
  const p = PENHA;
  return [
    // Madureira: slow across lines.
    bus("A1", "474", m.lng, m.lat, 6, timestamp),
    bus("A2", "474", m.lng, m.lat + STEP, 7, timestamp),
    bus("A3", "474", m.lng + STEP, m.lat + STEP * 2, 5, timestamp),
    bus("B1", "383", m.lng + STEP * 2, m.lat, 8, timestamp),
    bus("B2", "383", m.lng + STEP * 3, m.lat - STEP, 9, timestamp),
    bus("B3", "383", m.lng - STEP * 3, m.lat + STEP * 3, 6, timestamp),
    bus("C1", "621", m.lng - STEP * 2, m.lat, 0, timestamp),
    bus("C2", "621", m.lng - STEP * 4, m.lat - STEP * 2, 7, timestamp),
    bus("C3", "621", m.lng + STEP * 4, m.lat + STEP * 4, 8, timestamp),
    bus("D1", "778", m.lng, m.lat - STEP * 3, 5, timestamp),
    bus("D2", "778", m.lng + STEP * 5, m.lat - STEP * 4, 10, timestamp),
    // Penha: flowing.
    bus("E1", "497", p.lng, p.lat, 28, timestamp),
    bus("E2", "497", p.lng + 0.02, p.lat + 0.01, 31, timestamp),
    bus("F1", "350", p.lng + STEP * 2, p.lat, 26, timestamp),
    bus("F2", "350", p.lng - 0.02, p.lat - 0.01, 30, timestamp),
    bus("G1", "634", p.lng - STEP * 2, p.lat + STEP, 33, timestamp),
    bus("G2", "634", p.lng + 0.015, p.lat - 0.012, 29, timestamp),
  ];
}

/** Friday 2026-11-27, 18:10 in Rio (UTC-3). */
const TICK = Date.UTC(2026, 10, 27, 21, 10) / 1000;

const snapshot = (fetchedAt: number): TrafficSnapshot => ({
  source: "smtr-gtfs-rt",
  fetchedAt,
  vehicles: fleet(fetchedAt),
  cells: [],
});

export const SAMPLE_REGION = "zona-norte" as const;
export const SAMPLE_PREVIOUS = snapshot(TICK - 30);
export const SAMPLE_SNAPSHOT = snapshot(TICK);
export const SAMPLE_CONTEXT = [
  "Relato de cidadão (18:02): rua alagada na Estrada do Portela, perto do Mercadão de Madureira.",
  "Alerta de chuva forte para a Zona Norte entre 17h e 20h.",
];
