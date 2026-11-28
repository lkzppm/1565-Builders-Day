import { distanceMeters, nearestPlace, type Zone } from "./places";
import { SLOW_KMH, type TrafficSnapshot, type Vehicle } from "./types";

// What the agent's tools return. Plain functions over one snapshot, so they are testable without
// a model and reusable by the UI.

const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;
const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

function summarize(vehicles: Vehicle[]) {
  return {
    veiculos: vehicles.length,
    velocidade_media_kmh: round(mean(vehicles.map((vehicle) => vehicle.speedKmh))),
    parcela_lenta: round(
      vehicles.filter((vehicle) => vehicle.speedKmh < SLOW_KMH).length / (vehicles.length || 1),
      2,
    ),
  };
}

function topLines(vehicles: Vehicle[], limit = 5) {
  const counts = new Map<string, number>();
  for (const vehicle of vehicles) {
    if (vehicle.line) counts.set(vehicle.line, (counts.get(vehicle.line) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([linha, veiculos]) => ({ linha, veiculos }));
}

export function cityOverview(snapshot: TrafficSnapshot) {
  const zones = new Map<Zone, Vehicle[]>();
  for (const vehicle of snapshot.vehicles) {
    const { zone } = nearestPlace(vehicle.lng, vehicle.lat);
    zones.set(zone, [...(zones.get(zone) ?? []), vehicle]);
  }
  return {
    horario_da_leitura: new Date(snapshot.fetchedAt * 1000).toLocaleTimeString("pt-BR", {
      timeZone: "America/Sao_Paulo",
    }),
    cidade: summarize(snapshot.vehicles),
    // Share of the fleet whose speed is distance over time between fixes. The rest still carries
    // the instant GPS speed, which reads 0 at stops: low right after the server starts.
    velocidade_medida_por_deslocamento: round(
      snapshot.vehicles.filter((vehicle) => vehicle.speedFrom === "track").length /
        (snapshot.vehicles.length || 1),
      2,
    ),
    onibus: summarize(snapshot.vehicles.filter((vehicle) => vehicle.mode === "onibus")),
    brt: summarize(snapshot.vehicles.filter((vehicle) => vehicle.mode === "brt")),
    por_zona: [...zones.entries()].map(([zona, vehicles]) => ({ zona, ...summarize(vehicles) })),
    linhas_em_operacao: new Set(snapshot.vehicles.map((vehicle) => vehicle.line).filter(Boolean))
      .size,
  };
}

/** Grid cells where several vehicles are crawling at once: the signal a single bus at a stop can't fake. */
export function slowSpots(snapshot: TrafficSnapshot, limit = 8, minVehicles = 4) {
  const cellSize = 0.0045; // a little over the 400 m grid, to catch every vehicle in the cell
  return snapshot.cells
    .filter((cell) => cell.vehicles >= minVehicles)
    .sort((a, b) => b.slowShare * b.vehicles - a.slowShare * a.vehicles)
    .slice(0, limit)
    .map((cell) => {
      const inside = snapshot.vehicles.filter(
        (vehicle) =>
          Math.abs(vehicle.lng - cell.lng) < cellSize / 2 &&
          Math.abs(vehicle.lat - cell.lat) < cellSize / 2,
      );
      return {
        perto_de: nearestPlace(cell.lng, cell.lat).name,
        lng: round(cell.lng, 5),
        lat: round(cell.lat, 5),
        veiculos: cell.vehicles,
        velocidade_media_kmh: cell.avgSpeedKmh,
        parcela_lenta: cell.slowShare,
        linhas: topLines(inside),
      };
    });
}

/** Same line, same direction, closer than this: buses running in a convoy instead of spaced out. */
const BUNCH_METERS = 300;

function bunchedPairs(vehicles: Vehicle[]) {
  let pairs = 0;
  for (let i = 0; i < vehicles.length; i++) {
    for (let j = i + 1; j < vehicles.length; j++) {
      if (
        vehicles[i].direction === vehicles[j].direction &&
        distanceMeters(vehicles[i], vehicles[j]) < BUNCH_METERS
      ) {
        pairs += 1;
      }
    }
  }
  return pairs;
}

export type LineOrder = "mais_lentas" | "mais_veiculos" | "mais_comboios";

export function lineStatus(snapshot: TrafficSnapshot, order: LineOrder, limit = 10) {
  const lines = new Map<string, Vehicle[]>();
  for (const vehicle of snapshot.vehicles) {
    if (vehicle.line) lines.set(vehicle.line, [...(lines.get(vehicle.line) ?? []), vehicle]);
  }
  const rows = [...lines.entries()]
    // A few vehicles say little about a line: three buses parked at a terminal read as 0 km/h.
    .filter(([, vehicles]) => vehicles.length >= 5)
    .map(([linha, vehicles]) => ({
      linha,
      nome: vehicles[0].lineName,
      modo: vehicles[0].mode,
      ...summarize(vehicles),
      pares_em_comboio: bunchedPairs(vehicles),
    }));
  const key = {
    mais_lentas: (row: (typeof rows)[number]) => row.velocidade_media_kmh,
    mais_veiculos: (row: (typeof rows)[number]) => -row.veiculos,
    mais_comboios: (row: (typeof rows)[number]) => -row.pares_em_comboio,
  }[order];
  return rows.sort((a, b) => key(a) - key(b)).slice(0, limit);
}

export function lineDetail(snapshot: TrafficSnapshot, line: string) {
  const wanted = line.trim().toUpperCase();
  const vehicles = snapshot.vehicles.filter((vehicle) => vehicle.line?.toUpperCase() === wanted);
  if (vehicles.length === 0) return null;
  return {
    linha: vehicles[0].line,
    nome: vehicles[0].lineName,
    modo: vehicles[0].mode,
    ...summarize(vehicles),
    pares_em_comboio: bunchedPairs(vehicles),
    veiculos_agora: vehicles.map((vehicle) => ({
      id: vehicle.id,
      perto_de: nearestPlace(vehicle.lng, vehicle.lat).name,
      sentido: vehicle.direction,
      velocidade_kmh: vehicle.speedKmh,
      lng: round(vehicle.lng, 5),
      lat: round(vehicle.lat, 5),
    })),
  };
}
