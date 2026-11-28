import { distanceMeters, nearestPlace } from "@/lib/traffic/places";
import {
  SLOW_KMH,
  type TrafficSnapshot,
  type Vehicle,
  type VehicleMode,
} from "@/lib/traffic/types";
import type {
  Swarm,
  SwarmAgent,
  SwarmFinding,
  SwarmLevel,
  SwarmMessage,
  SwarmState,
} from "./types";

// The agent tree computed by RULES from one live GPS reading. The team's engine runs the same
// four levels with an LLM agent per scope (docs/SPEC.md section 3), but its runtime is not here
// and it reads a replay dataset, so every report below is a rule report (author "regra"). When
// the engine's Relatorio feed arrives it maps onto the same Swarm shape and the UI stays as is.
//
// The rules adapt SPEC 4.2 to what a single reading offers: no shapes and no stops, only
// positions, speeds and the reading before this one.

const AUTHOR = "regra";
/** A vehicle under this speed counts as stopped (km/h). */
const STOPPED_KMH = 3;
/** Two fixes closer than this are the same place (m). */
const SAME_PLACE_M = 30;
/** Two vehicles of a line and direction closer than this run together (m). */
export const BUNCH_M = 400;
/** Side of the grid square a corridor is looked for in (m). */
const STRETCH_M = 1500;
/** Distinct lines a square needs to be a shared stretch. */
const STRETCH_LINES = 3;
/** Stretches kept per region, the busiest ones. */
const STRETCHES_PER_REGION = 6;

// The team's five operational regions, mirrored from engine/regional/regions.ts (that module
// reads files at import time, so it cannot ship to the browser). The first rule that matches
// wins, as there. Anchors are where the regional agent stands: on land, near each region's middle.
export const REGIONS = [
  { id: "centro", name: "Centro", lng: -43.183, lat: -22.903 },
  { id: "zona-sul", name: "Zona Sul", lng: -43.19, lat: -22.958 },
  { id: "zona-norte", name: "Zona Norte", lng: -43.29, lat: -22.872 },
  { id: "barra-jacarepagua", name: "Barra/Jacarepaguá", lng: -43.37, lat: -22.965 },
  { id: "zona-oeste", name: "Zona Oeste", lng: -43.52, lat: -22.89 },
] as const;
export type RegionId = (typeof REGIONS)[number]["id"];

export function regionOf(lat: number, lng: number): RegionId {
  if (lng < -43.52) return "zona-oeste";
  if (lng < -43.29 && lat < -22.905) return "barra-jacarepagua";
  if (lng < -43.4) return "zona-oeste";
  if ((lat < -22.925 && lng > -43.2) || (lat < -22.945 && lng >= -43.29)) return "zona-sul";
  if (lng >= -43.215 && lat >= -22.925 && lat <= -22.885) return "centro";
  return "zona-norte";
}

const SEVERITY: Record<SwarmState, number> = { ok: 0, atencao: 1, critico: 2 };
const LEVEL_RANK: Record<SwarmLevel, number> = { regional: 0, rota: 1, linha: 2, veiculo: 3 };

const kmh = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });
const meters = (value: number) => `${Math.round(value / 10) * 10} m`;

const COS = Math.cos((22.9 * Math.PI) / 180);
const CELL_LAT = STRETCH_M / 111_320;
const CELL_LNG = CELL_LAT / COS;
const cellKey = (vehicle: Vehicle) =>
  `${Math.floor(vehicle.lng / CELL_LNG)}:${Math.floor(vehicle.lat / CELL_LAT)}`;

const slug = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const compareIds = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byId = <T extends { id: string }>(a: T, b: T) => compareIds(a.id, b.id);
const isEstimate = (vehicle: Vehicle) => vehicle.estimated === true || vehicle.mode === "metro";

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** The member of a group nearest to its centroid: a real position on a street, never the sea. */
function anchorOf(vehicles: Vehicle[]): Vehicle {
  let lng = 0;
  let lat = 0;
  for (const vehicle of vehicles) {
    lng += vehicle.lng / vehicles.length;
    lat += vehicle.lat / vehicles.length;
  }
  let best = vehicles[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const vehicle of vehicles) {
    const distance = ((vehicle.lng - lng) * COS) ** 2 + (vehicle.lat - lat) ** 2;
    if (distance < bestDistance || (distance === bestDistance && vehicle.id < best.id)) {
      best = vehicle;
      bestDistance = distance;
    }
  }
  return best;
}

type VehicleRead = {
  vehicle: Vehicle;
  agentId: string;
  estimated: boolean;
  /** Stopped in this reading and the one before, in the same place. */
  stopped: boolean;
  /** The nearest vehicle of its line and direction it runs bunched with. */
  bunchedWith: { id: string; meters: number } | null;
};

type LineRead = {
  id: string;
  line: string;
  mode: VehicleMode;
  estimated: boolean;
  vehicles: VehicleRead[];
  anchor: Vehicle;
  bunches: VehicleRead[][];
  medianKmh: number;
  slow: boolean;
  state: SwarmState;
  awake: boolean;
  summary: string;
  parent: string;
};

type StretchRead = {
  id: string;
  /** The grid squares it covers: neighboring squares near the same place are one corridor. */
  keys: string[];
  region: RegionId;
  place: string;
  vehicles: Vehicle[];
  lines: Set<string>;
  anchor: Vehicle;
};

/**
 * The agent tree for one GPS reading: who is awake, what each reports to its superior. Pure, so
 * the same reading always gives the same tree. `previous` is the reading before it, for anything
 * that needs two fixes (a vehicle that has not moved).
 */
export function buildSwarm(
  snapshot: TrafficSnapshot,
  previous: TrafficSnapshot | null = null,
): Swarm {
  const before = new Map<string, Vehicle>();
  // A reading is not its own predecessor: the same or a later reading proves nothing about time.
  const earlier = previous && previous.fetchedAt < snapshot.fetchedAt ? previous : null;
  for (const vehicle of earlier?.vehicles ?? []) before.set(vehicle.id, vehicle);

  // Vehicles: only those with a known line have a superior to report to.
  const reads: VehicleRead[] = [];
  for (const vehicle of snapshot.vehicles) {
    if (!vehicle.line) continue;
    const last = before.get(vehicle.id);
    const estimated = isEstimate(vehicle);
    reads.push({
      vehicle,
      agentId: `${vehicle.mode === "metro" ? "metro" : "onibus"}:${vehicle.id}`,
      estimated,
      stopped:
        !estimated &&
        last !== undefined &&
        // A repeated fix is the same evidence twice, not a vehicle that waited.
        last.timestamp < vehicle.timestamp &&
        vehicle.speedKmh < STOPPED_KMH &&
        last.speedKmh < STOPPED_KMH &&
        distanceMeters(vehicle, last) <= SAME_PLACE_M,
      bunchedWith: null,
    });
  }
  reads.sort((a, b) => compareIds(a.agentId, b.agentId));

  // Lines, and the bunches inside each line and direction.
  const groups = new Map<string, VehicleRead[]>();
  for (const read of reads) {
    const key = read.vehicle.line as string;
    const group = groups.get(key);
    if (group) group.push(read);
    else groups.set(key, [read]);
  }
  const lines: LineRead[] = [];
  for (const [line, members] of groups) {
    const estimated = members.every((read) => read.estimated);
    const measured = members.filter((read) => !read.estimated);
    const medianKmh = median(measured.map((read) => read.vehicle.speedKmh));
    lines.push({
      id: `linha:${line}`,
      line,
      mode: members[0].vehicle.mode,
      estimated,
      vehicles: members,
      anchor: anchorOf(members.map((read) => read.vehicle)),
      bunches: findBunches(measured),
      medianKmh,
      slow: measured.length >= 3 && medianKmh < SLOW_KMH,
      state: "ok",
      awake: false,
      summary: "",
      parent: "",
    });
  }
  lines.sort(byId);

  for (const line of lines) {
    const findings = line.bunches.length + (line.slow ? 1 : 0);
    const inBunches = line.bunches.reduce((sum, bunch) => sum + bunch.length, 0);
    line.state =
      findings >= 2 || (findings > 0 && inBunches * 2 >= line.vehicles.length)
        ? "critico"
        : findings === 1
          ? "atencao"
          : "ok";
    // A line reads its vehicles' reports, so an awake vehicle wakes it even with no finding.
    line.awake = findings > 0 || line.vehicles.some((read) => read.stopped || read.bunchedWith);
    line.summary = lineSummary(line);
  }

  // Corridors: grid squares crossed by several lines, the busiest few per region.
  const stretches = findStretches(reads);
  const stretchByKey = new Map(
    stretches.flatMap((stretch) => stretch.keys.map((key) => [key, stretch] as const)),
  );
  for (const line of lines) line.parent = parentStretch(line, stretchByKey, stretches).id;

  // Agents, bottom up.
  const agents: SwarmAgent[] = [];
  const agentById = new Map<string, SwarmAgent>();
  const add = (agent: SwarmAgent) => {
    agents.push(agent);
    agentById.set(agent.id, agent);
  };

  for (const line of lines) {
    for (const read of line.vehicles) {
      const { vehicle } = read;
      const awake = !read.estimated && (read.stopped || read.bunchedWith !== null);
      add({
        id: read.agentId,
        level: "veiculo",
        parent: line.id,
        label: `${line.line} · ${vehicle.id}`,
        lng: vehicle.lng,
        lat: vehicle.lat,
        state: awake ? "atencao" : "ok",
        awake,
        summary: vehicleSummary(read),
        author: AUTHOR,
        mode: vehicle.mode,
        vehicleId: vehicle.id,
        children: 0,
      });
    }
    add({
      id: line.id,
      level: "linha",
      parent: line.parent,
      label: line.line,
      lng: line.anchor.lng,
      lat: line.anchor.lat,
      state: line.state,
      awake: line.awake,
      summary: line.summary,
      author: AUTHOR,
      mode: line.mode,
      vehicleId: null,
      children: line.vehicles.length,
      ...withFindings(lineFindings(line)),
    });
  }

  const linesByStretch = new Map<string, LineRead[]>();
  for (const line of lines) {
    const list = linesByStretch.get(line.parent);
    if (list) list.push(line);
    else linesByStretch.set(line.parent, [line]);
  }
  const stretchState = new Map<string, SwarmState>();
  for (const stretch of stretches) {
    const children = linesByStretch.get(stretch.id) ?? [];
    const { state, summary, finding } = stretchVerdict(stretch);
    stretchState.set(stretch.id, state);
    add({
      id: stretch.id,
      level: "rota",
      parent: `regional:${stretch.region}`,
      label: `Corredor ${stretch.place}`,
      lng: stretch.anchor.lng,
      lat: stretch.anchor.lat,
      state,
      // SPEC: a corridor wakes on its own trigger or when a child line is in attention.
      awake: state !== "ok" || children.some((line) => line.state !== "ok"),
      summary,
      author: AUTHOR,
      mode: null,
      vehicleId: null,
      children: children.length,
      ...withFindings(finding ? [finding] : []),
    });
  }

  for (const region of REGIONS) {
    const children = stretches.filter((stretch) => stretch.region === region.id);
    const states = children.map((stretch) => stretchState.get(stretch.id) ?? "ok");
    const critical = states.filter((state) => state === "critico").length;
    const attention = states.filter((state) => state === "atencao").length;
    const childIds = new Set(children.map((stretch) => stretch.id));
    const alertLines = lines.filter((line) => childIds.has(line.parent) && line.state !== "ok");
    const state: SwarmState =
      critical >= 2 ? "critico" : critical + attention > 0 ? "atencao" : "ok";
    add({
      id: `regional:${region.id}`,
      level: "regional",
      parent: null,
      label: region.name,
      lng: region.lng,
      lat: region.lat,
      state,
      // The regional agent reads its corridors every tick (SPEC section 3).
      awake: children.length > 0,
      summary: regionSummary(region.name, children.length, critical, attention, alertLines.length),
      author: AUTHOR,
      mode: null,
      vehicleId: null,
      children: children.length,
      ...withFindings(
        critical + attention > 0
          ? [
              {
                kind: "regiao",
                corridors: children.length,
                critical,
                attention,
                alertLines: alertLines.length,
              },
            ]
          : [],
      ),
    });
  }

  // Messages. Down first: a superior in attention asks its worst subordinate, which wakes it (in
  // the engine consultar_filho runs the child). Then every awake agent reports up.
  const childrenOf = new Map<string, SwarmAgent[]>();
  for (const agent of agents) {
    if (!agent.parent) continue;
    const list = childrenOf.get(agent.parent);
    if (list) list.push(agent);
    else childrenOf.set(agent.parent, [agent]);
  }
  const vehicleReads = new Map(reads.map((read) => [read.agentId, read]));
  const lineById = new Map(lines.map((line) => [line.id, line]));
  const messages: SwarmMessage[] = [];
  const topDown = [...agents].sort(
    (a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || compareIds(a.id, b.id),
  );
  for (const agent of topDown) {
    if (agent.state === "ok" || !agent.awake) continue;
    const child = worstChild(childrenOf.get(agent.id) ?? [], vehicleReads, lineById);
    if (!child) continue;
    child.awake = true;
    messages.push({
      id: `consulta:${agent.id}>${child.id}`,
      kind: "consulta",
      from: agent.id,
      to: child.id,
      text: question(agent, child, vehicleReads.get(child.id), lineById.get(child.id)),
      state: agent.state,
    });
  }
  for (const agent of agents) {
    if (!agent.awake || !agent.parent || !agentById.has(agent.parent)) continue;
    messages.push({
      id: `relatorio:${agent.id}>${agent.parent}`,
      kind: "relatorio",
      from: agent.id,
      to: agent.parent,
      text: agent.summary,
      state: agent.state,
    });
  }

  // Directives. SPEC 4.4 has one deterministic action, segurar_no_ponto for a bunch: the line
  // holds the vehicle at the back so the gap behind it closes. Without shapes, "the back" is read
  // from the bunch's own heading; a bunch with no reported bearing gets no directive. RioWay has
  // no approval step and nothing here reaches the real operation, so the text says so.
  for (const line of lines) {
    for (const bunch of line.bunches) {
      const back = vehicleAtBack(bunch);
      if (!back?.bunchedWith) continue;
      messages.push({
        id: `diretiva:${line.id}>${back.agentId}`,
        kind: "diretiva",
        from: line.id,
        to: back.agentId,
        text: `Segurar no ponto por até 3 min: comboio com ${back.bunchedWith.id} a ${meters(back.bunchedWith.meters)} à frente. Sugerida por regra, não enviada à operação.`,
        state: line.state,
      });
    }
  }

  // Top of the tree first, so the panel and the layers read in rank order.
  agents.sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || compareIds(a.id, b.id));
  const rankOf = (id: string) => LEVEL_RANK[agentById.get(id)?.level ?? "veiculo"];
  messages.sort(
    (a, b) =>
      SEVERITY[b.state] - SEVERITY[a.state] ||
      rankOf(a.from) - rankOf(b.from) ||
      compareIds(a.id, b.id),
  );
  return { tick: snapshot.fetchedAt, agents, messages };
}

/** The bunched vehicle furthest back along the bunch's mean heading, or null without headings. */
function vehicleAtBack(bunch: VehicleRead[]): VehicleRead | null {
  let east = 0;
  let north = 0;
  for (const { vehicle } of bunch) {
    if (vehicle.bearing === null) continue;
    const radians = (vehicle.bearing * Math.PI) / 180;
    east += Math.sin(radians);
    north += Math.cos(radians);
  }
  if (Math.hypot(east, north) < 1e-6) return null;
  let back: VehicleRead | null = null;
  let backAlong = Number.POSITIVE_INFINITY;
  for (const read of bunch) {
    const along = read.vehicle.lng * COS * east + read.vehicle.lat * north;
    if (along < backAlong || (along === backAlong && back && read.agentId < back.agentId)) {
      back = read;
      backAlong = along;
    }
  }
  return back;
}

/** Clusters of a line's vehicles, same direction, within BUNCH_M of each other, not both stopped. */
function findBunches(members: VehicleRead[]): VehicleRead[][] {
  const parent = members.map((_, i) => i);
  const root = (i: number): number => {
    let at = i;
    while (parent[at] !== at) {
      parent[at] = parent[parent[at]];
      at = parent[at];
    }
    return at;
  };
  for (let i = 0; i < members.length; i++) {
    const a = members[i].vehicle;
    for (let j = i + 1; j < members.length; j++) {
      const b = members[j].vehicle;
      if (a.direction !== b.direction) continue;
      if (a.speedKmh < STOPPED_KMH && b.speedKmh < STOPPED_KMH) continue;
      const gap = distanceMeters(a, b);
      if (gap > BUNCH_M) continue;
      parent[root(j)] = root(i);
      for (const [self, other] of [
        [members[i], b],
        [members[j], a],
      ] as const) {
        if (!self.bunchedWith || gap < self.bunchedWith.meters) {
          self.bunchedWith = { id: other.id, meters: gap };
        }
      }
    }
  }
  const clusters = new Map<number, VehicleRead[]>();
  members.forEach((read, i) => {
    if (!read.bunchedWith) return;
    const key = root(i);
    const cluster = clusters.get(key);
    if (cluster) cluster.push(read);
    else clusters.set(key, [read]);
  });
  return [...clusters.values()];
}

function findStretches(reads: VehicleRead[]): StretchRead[] {
  const cells = new Map<string, { vehicles: Vehicle[]; lines: Set<string> }>();
  for (const { vehicle, estimated } of reads) {
    if (estimated) continue;
    const key = cellKey(vehicle);
    let cell = cells.get(key);
    if (!cell) {
      cell = { vehicles: [], lines: new Set() };
      cells.set(key, cell);
    }
    cell.vehicles.push(vehicle);
    cell.lines.add(vehicle.line as string);
  }
  const candidates: StretchRead[] = [];
  for (const [key, cell] of cells) {
    if (cell.lines.size < STRETCH_LINES) continue;
    const [ix, iy] = key.split(":").map(Number);
    const lng = (ix + 0.5) * CELL_LNG;
    const lat = (iy + 0.5) * CELL_LAT;
    const place = nearestPlace(lng, lat).name;
    candidates.push({
      id: `rota:${slug(place)}-${Math.abs(ix)}-${Math.abs(iy)}`,
      keys: [key],
      region: regionOf(lat, lng),
      place,
      vehicles: cell.vehicles,
      lines: cell.lines,
      anchor: anchorOf(cell.vehicles),
    });
  }
  // Squares near the same neighborhood are one corridor to a reader ("Corredor Madureira" twice
  // says nothing): merge them into the busiest one, which keeps its id.
  candidates.sort((a, b) => b.vehicles.length - a.vehicles.length || byId(a, b));
  const merged = new Map<string, StretchRead>();
  for (const candidate of candidates) {
    const group = `${candidate.region}|${candidate.place}`;
    const into = merged.get(group);
    if (!into) {
      merged.set(group, candidate);
      continue;
    }
    into.keys.push(...candidate.keys);
    into.vehicles = [...into.vehicles, ...candidate.vehicles];
    for (const line of candidate.lines) into.lines.add(line);
  }
  for (const stretch of merged.values()) {
    if (stretch.keys.length > 1) stretch.anchor = anchorOf(stretch.vehicles);
  }
  const kept: StretchRead[] = [];
  for (const region of REGIONS) {
    kept.push(
      ...[...merged.values()]
        .filter((stretch) => stretch.region === region.id)
        .sort((a, b) => b.vehicles.length - a.vehicles.length || byId(a, b))
        .slice(0, STRETCHES_PER_REGION),
    );
  }
  kept.sort(byId);
  // The same place in two regions (a border neighborhood) still needs telling apart.
  const seen = new Map<string, number>();
  for (const stretch of kept) {
    const count = (seen.get(stretch.place) ?? 0) + 1;
    seen.set(stretch.place, count);
    if (count > 1) stretch.place = `${stretch.place} ${count}`;
  }
  return kept;
}

/** The stretch holding most of the line's vehicles, else the nearest one of its region. */
function parentStretch(
  line: LineRead,
  byKey: Map<string, StretchRead>,
  stretches: StretchRead[],
): StretchRead {
  const counts = new Map<StretchRead, number>();
  for (const { vehicle, estimated } of line.vehicles) {
    if (estimated) continue;
    const stretch = byKey.get(cellKey(vehicle));
    if (stretch) counts.set(stretch, (counts.get(stretch) ?? 0) + 1);
  }
  let best: StretchRead | null = null;
  let bestCount = 0;
  for (const [stretch, count] of counts) {
    if (count > bestCount || (count === bestCount && best && stretch.id < best.id)) {
      best = stretch;
      bestCount = count;
    }
  }
  if (best) return best;
  const region = regionOf(line.anchor.lat, line.anchor.lng);
  const local = stretches.filter((stretch) => stretch.region === region);
  let nearest: StretchRead | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const stretch of local.length ? local : stretches) {
    const distance = distanceMeters(stretch.anchor, line.anchor);
    if (distance < nearestDistance) {
      nearest = stretch;
      nearestDistance = distance;
    }
  }
  if (nearest) return nearest;
  // No corridor anywhere in this reading (a near-empty feed): the line reports to a stand-in
  // stretch of its region, so the tree stays whole.
  const standIn: StretchRead = {
    id: `rota:${region}`,
    keys: [`regiao:${region}`],
    region,
    place: nearestPlace(line.anchor.lng, line.anchor.lat).name,
    vehicles: [],
    lines: new Set(),
    anchor: line.anchor,
  };
  stretches.push(standIn);
  stretches.sort(byId);
  byKey.set(standIn.keys[0], standIn);
  return standIn;
}

function vehicleSummary(read: VehicleRead): string {
  if (read.estimated) return "posição estimada pela grade horária";
  const { vehicle } = read;
  const parts: string[] = [];
  if (read.stopped) {
    parts.push(
      `parado desde a leitura anterior perto de ${nearestPlace(vehicle.lng, vehicle.lat).name}`,
    );
  }
  if (read.bunchedWith) {
    parts.push(`em comboio com ${read.bunchedWith.id}, a ${meters(read.bunchedWith.meters)}`);
  }
  if (!parts.length) return `em movimento a ${kmh.format(vehicle.speedKmh)} km/h`;
  const text = parts.join("; ");
  return text[0].toUpperCase() + text.slice(1);
}

function lineSummary(line: LineRead): string {
  if (line.estimated) return `${line.line}: posição estimada pela grade horária`;
  const findings: string[] = [];
  for (const bunch of line.bunches) {
    const place = nearestPlace(bunch[0].vehicle.lng, bunch[0].vehicle.lat).name;
    findings.push(`comboio de ${bunch.length} veículos perto de ${place}`);
  }
  if (line.slow) {
    findings.push(
      `linha lenta, mediana de ${kmh.format(line.medianKmh)} km/h em ${line.vehicles.length} veículos`,
    );
  }
  if (findings.length) return `${line.line}: ${findings.join("; ")}`;
  const stopped = line.vehicles.filter((read) => read.stopped).length;
  if (stopped) {
    const count = stopped === 1 ? "1 veículo parado" : `${stopped} veículos parados`;
    return `${line.line}: ${count}, sem comboio nem lentidão da linha`;
  }
  const count = line.vehicles.length === 1 ? "1 veículo" : `${line.vehicles.length} veículos`;
  return `${line.line}: ${count}, mediana de ${kmh.format(line.medianKmh)} km/h`;
}

/** The key is left out when there is nothing, so an agent with no finding is the same object. */
const withFindings = (findings: SwarmFinding[]): { findings?: SwarmFinding[] } =>
  findings.length ? { findings } : {};

/** The evidence behind a line's summary: its bunches, biggest first, then its slowness. */
function lineFindings(line: LineRead): SwarmFinding[] {
  const bunches: SwarmFinding[] = line.bunches
    .map((bunch) => {
      const vehicles = bunch.map((read) => read.vehicle);
      const anchor = anchorOf(vehicles);
      return {
        kind: "comboio" as const,
        place: nearestPlace(bunch[0].vehicle.lng, bunch[0].vehicle.lat).name,
        lng: anchor.lng,
        lat: anchor.lat,
        vehicles: vehicles.map((vehicle) => vehicle.id).sort(compareIds),
      };
    })
    .sort(
      (a, b) =>
        b.vehicles.length - a.vehicles.length ||
        compareIds(a.place, b.place) ||
        compareIds(a.vehicles[0], b.vehicles[0]),
    );
  if (!line.slow) return bunches;
  const measured = line.vehicles.filter((read) => !read.estimated).length;
  return [...bunches, { kind: "linha_lenta", medianKmh: line.medianKmh, vehicles: measured }];
}

/** Whose slowness it is: a stretch is slow only when the slow vehicles belong to 2 lines or more. */
function stretchVerdict(stretch: StretchRead): {
  state: SwarmState;
  summary: string;
  finding?: SwarmFinding;
} {
  const name = `Corredor ${stretch.place}`;
  if (!stretch.vehicles.length) {
    return { state: "ok", summary: `${name}: sem corredor compartilhado nesta leitura` };
  }
  const slow = stretch.vehicles.filter((vehicle) => vehicle.speedKmh < SLOW_KMH);
  const slowLines = new Set(slow.map((vehicle) => vehicle.line));
  const share = slow.length / stretch.vehicles.length;
  const total = `${stretch.vehicles.length} veículos de ${stretch.lines.size} linhas`;
  if (slowLines.size >= 2 && share >= 0.4) {
    let west = Number.POSITIVE_INFINITY;
    let south = Number.POSITIVE_INFINITY;
    let east = Number.NEGATIVE_INFINITY;
    let north = Number.NEGATIVE_INFINITY;
    for (const vehicle of stretch.vehicles) {
      west = Math.min(west, vehicle.lng);
      south = Math.min(south, vehicle.lat);
      east = Math.max(east, vehicle.lng);
      north = Math.max(north, vehicle.lat);
    }
    return {
      state: share >= 0.6 ? "critico" : "atencao",
      summary: `${name}: ${percent.format(share)} lentos em ${slowLines.size} linhas, a lentidão é do corredor (${total})`,
      finding: {
        kind: "corredor_lento",
        share,
        slow: slow.length,
        vehicles: stretch.vehicles.length,
        lines: stretch.lines.size,
        slowLines: ([...slowLines] as string[]).sort(compareIds),
        bounds: [west, south, east, north],
      },
    };
  }
  if (slowLines.size === 1 && slow.length >= 2) {
    return {
      state: "ok",
      summary: `${name}: a lentidão é só da linha ${[...slowLines][0]}, não do corredor (${total})`,
    };
  }
  return {
    state: "ok",
    summary: `${name}: fluindo, ${percent.format(share)} lentos (${total})`,
  };
}

function regionSummary(
  name: string,
  stretches: number,
  critical: number,
  attention: number,
  alertLines: number,
): string {
  if (!stretches) return `${name}: nenhum corredor com 3 linhas ou mais nesta leitura`;
  const flagged = [
    critical ? `${critical} ${critical === 1 ? "corredor crítico" : "corredores críticos"}` : "",
    attention ? `${attention} em atenção` : "",
  ].filter(Boolean);
  const corridors = flagged.length
    ? `${flagged.join(" e ")} de ${stretches}`
    : `${stretches} ${stretches === 1 ? "corredor fluindo" : "corredores fluindo"}`;
  const lines = alertLines
    ? `${alertLines} ${alertLines === 1 ? "linha" : "linhas"} com achados`
    : "nenhuma linha com achados";
  return `${name}: ${corridors}; ${lines}`;
}

function worstChild(
  children: SwarmAgent[],
  vehicleReads: Map<string, VehicleRead>,
  lines: Map<string, LineRead>,
): SwarmAgent | null {
  let best: SwarmAgent | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const child of children) {
    const read = vehicleReads.get(child.id);
    const line = lines.get(child.id);
    // Severity first; then what makes the question worth asking (a bunched or stopped vehicle, a
    // line with findings, a busy corridor); then the slower vehicle.
    let score = SEVERITY[child.state] * 1000;
    if (read) {
      if (read.estimated) continue;
      score += (read.bunchedWith ? 200 : 0) + (read.stopped ? 100 : 0) - read.vehicle.speedKmh;
    } else if (line) {
      if (line.estimated) continue;
      score += line.bunches.length * 100 + (line.slow ? 50 : 0) + line.vehicles.length;
    } else {
      score += child.children;
    }
    if (score > bestScore || (score === bestScore && best && child.id < best.id)) {
      best = child;
      bestScore = score;
    }
  }
  return best;
}

function question(
  from: SwarmAgent,
  to: SwarmAgent,
  read: VehicleRead | undefined,
  line: LineRead | undefined,
): string {
  if (from.level === "linha" && read) {
    if (read.bunchedWith) {
      return `Comboio com ${read.bunchedWith.id} a ${meters(read.bunchedWith.meters)}: você saiu atrasado ou ele adiantado?`;
    }
    if (read.stopped) return "Parado no terminal ou na rua?";
    return `A ${kmh.format(read.vehicle.speedKmh)} km/h: trânsito ou embarque demorado?`;
  }
  if (from.level === "rota") {
    return line?.slow || line?.bunches.length
      ? `Linha ${to.label}: a lentidão é sua ou do corredor todo?`
      : `Linha ${to.label}: algum veículo parado neste trecho?`;
  }
  if (from.level === "regional") {
    return `${to.label}: precisa de reforço de frota ou é incidente na via?`;
  }
  return `${to.label}: o que está acontecendo aí?`;
}
