import type { Layer, PickingInfo } from "@deck.gl/core";
import { LineLayer, ScatterplotLayer, TextLayer } from "@deck.gl/layers";
import { SimpleMeshLayer } from "@deck.gl/mesh-layers";
import { branchIds, indexSwarm } from "@/lib/swarm/tree";
import {
  SWARM_LEVELS,
  type Swarm,
  type SwarmAgent,
  type SwarmLevel,
  type SwarmMessage,
  type SwarmState,
} from "@/lib/swarm/types";
import type { MapFrame } from "../frame";
import type { MapColors } from "../map-style";
import { mapTip } from "../map-tip";
import { characterEyes, characterMesh } from "../models/character-meshes";
import { toDeckMesh } from "../models/mesh-kit";
import type { Rgb } from "../read-tokens";

// The agent tree drawn over the live map: one character per agent, in the blue of its rank and
// floating at a height that says it (vehicle helpers ride their vehicle, regional chiefs float
// highest), a thin link up to each superior, and the messages of this tick travelling along those
// links: a report rises, a query or a directive comes down.
//
// Sizes and heights are set in screen pixels and turned into meters for the current zoom, so the
// tree reads the same from city-wide to a few blocks; the heights never drop below a floor in
// meters, so zoomed in the tiers keep their real spacing.
//
// This runs on every frame the map draws. Everything that depends only on the swarm (who is
// drawn, the links, the packets) is built once per swarm object and kept in stable arrays; a
// frame only moves positions in place and passes cheap props and update triggers.

/** Character height on screen, by rank: the rank reads by size first. */
const SIZE_PX: Record<SwarmLevel, number> = { veiculo: 10, linha: 14, rota: 20, regional: 32 };
/** Height above the ground, in pixels and at least in meters. */
const ALTITUDE_PX: Record<SwarmLevel, number> = { veiculo: 10, linha: 40, rota: 85, regional: 150 };
const ALTITUDE_M: Record<SwarmLevel, number> = { veiculo: 6, linha: 120, rota: 350, regional: 800 };
/** Vehicle agents drawn at most (the awake ones, most severe first). */
const MAX_VEHICLES = 150;
/**
 * The tree unfolds as the camera comes down. City-wide: regions, corridors and the critical
 * lines only. From MID_ZOOM: every awake line and the awake vehicle helpers. From NEAR_ZOOM:
 * sleeping lines too.
 */
const MID_ZOOM = 12;
const NEAR_ZOOM = 13.5;
/** Corridor names from this zoom in; further out only the regions are named. */
const CORRIDOR_LABEL_ZOOM = 11.5;
/** One trip of a message along its link. */
const TRIP_MS = 2500;
const BOB_MS = 3200;
const BOB_PX = 2.5;

const SEVERITY: Record<SwarmState, number> = { ok: 0, atencao: 1, critico: 2 };

type Node = {
  agent: SwarmAgent;
  /** Where the character stands on this frame: [lng, lat, meters]. Moved in place. */
  pos: [number, number, number];
  phase: number;
  /** Trip phases of the messages that end at this agent, for the bump when one arrives. */
  incoming: number[];
  parent: Node | null;
};

type Link = { child: Node; parent: Node };

type Packet = {
  message: SwarmMessage;
  from: Node;
  to: Node;
  phase: number;
  pos: [number, number, number];
};

type Band = {
  byLevel: Record<SwarmLevel, Node[]>;
  nodes: Node[];
  links: Link[];
  packets: Packet[];
  /** Label candidates, by priority: regions, then corridors, then lines. */
  labels: Node[];
};

type Prepared = {
  far: Band;
  mid: Band;
  near: Band;
  /** The labels kept after collisions, for one camera; recomputed when the camera moves. */
  placed: { key: string; labels: Node[] } | null;
};

const prepared = new WeakMap<Swarm, Prepared>();

/** 0 to 1, stable for an id: staggers bobbing and packets without any randomness. */
function hashPhase(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967296;
}

function prepare(swarm: Swarm): Prepared {
  let ready = prepared.get(swarm);
  if (ready) return ready;
  const nodes = new Map<string, Node>();
  for (const agent of swarm.agents) {
    nodes.set(agent.id, {
      agent,
      pos: [agent.lng, agent.lat, 0],
      phase: hashPhase(agent.id),
      incoming: [],
      parent: null,
    });
  }
  for (const node of nodes.values()) {
    node.parent = node.agent.parent ? (nodes.get(node.agent.parent) ?? null) : null;
  }
  const vehicles = swarm.agents
    .filter((agent) => agent.level === "veiculo" && agent.awake)
    .sort((a, b) => SEVERITY[b.state] - SEVERITY[a.state] || (a.id < b.id ? -1 : 1))
    .slice(0, MAX_VEHICLES)
    .map((agent) => nodes.get(agent.id) as Node);
  const all = (level: SwarmLevel, awakeOnly = false) =>
    swarm.agents
      .filter((agent) => agent.level === level && (!awakeOnly || agent.awake))
      .map((agent) => nodes.get(agent.id) as Node);
  const regional = all("regional");
  const rota = all("rota");
  const band = (linha: Node[], veiculo: Node[]): Band => {
    const byLevel = { veiculo, linha, rota, regional };
    const drawn = new Set<Node>([...veiculo, ...linha, ...rota, ...regional]);
    const links: Link[] = [];
    for (const child of drawn) {
      if (child.parent && drawn.has(child.parent)) links.push({ child, parent: child.parent });
    }
    const packets: Packet[] = [];
    for (const message of swarm.messages) {
      const from = nodes.get(message.from);
      const to = nodes.get(message.to);
      if (!from || !to || !drawn.has(from) || !drawn.has(to)) continue;
      packets.push({ message, from, to, phase: hashPhase(message.id), pos: [0, 0, 0] });
    }
    const bySeverity = (a: Node, b: Node) =>
      SEVERITY[b.agent.state] - SEVERITY[a.agent.state] || (a.agent.id < b.agent.id ? -1 : 1);
    return {
      byLevel,
      nodes: [...drawn],
      links,
      packets,
      labels: [...regional, ...[...rota].sort(bySeverity), ...[...linha].sort(bySeverity)],
    };
  };
  const awakeLines = all("linha", true);
  ready = {
    far: band(
      awakeLines.filter((node) => node.agent.state === "critico"),
      [],
    ),
    mid: band(awakeLines, vehicles),
    near: band(all("linha"), vehicles),
    placed: null,
  };
  // Arrivals, for the bump. A node keeps at most four, which is plenty to look busy.
  for (const node of nodes.values()) node.incoming = [];
  for (const packet of ready.near.packets) {
    if (packet.to.incoming.length < 4) packet.to.incoming.push(packet.phase);
  }
  prepared.set(swarm, ready);
  return ready;
}

/** Meters per screen pixel at Rio's latitude for a MapLibre zoom (512 px tiles). */
const metersPerPixel = (zoom: number) => (78271.517 * Math.cos((22.9 * Math.PI) / 180)) / 2 ** zoom;

const fract = (value: number) => value - Math.floor(value);

/** 0 to 1 to 0 just after a packet lands, else 0. */
function bump(node: Node, timeMs: number): number {
  let peak = 0;
  for (const phase of node.incoming) {
    const u = fract(timeMs / TRIP_MS + phase);
    if (u < 0.16) peak = Math.max(peak, Math.sin((Math.PI * u) / 0.16));
  }
  return peak;
}

/** The blue of each rank (styles/tokens.css): the speed bands belong to the vehicles. */
const LEVEL_COLOR: Record<SwarmLevel, keyof MapColors> = {
  veiculo: "agentVeiculo",
  linha: "agentLinha",
  rota: "agentRota",
  regional: "agentRegional",
};

/** An alarmed agent's state, as a speed-band color: it tints the link up to its superior. */
const stateColor = (agent: SwarmAgent, colors: MapColors): Rgb =>
  agent.state === "critico" ? colors.slow : colors.medium;

/** The two deepest blues swallow the character's dark eyes: these ranks get white ones. */
const WHITE_EYES: readonly SwarmLevel[] = ["rota", "regional"];

/** `base` for an agent that is awake; a sleeping one sinks toward the surface, in either theme. */
function awakeOrDim(
  agent: SwarmAgent,
  base: Rgb,
  colors: MapColors,
): [number, number, number, number] {
  if (agent.awake) return [base[0], base[1], base[2], 255];
  const mix = 0.5;
  return [
    Math.round(base[0] * (1 - mix) + colors.raised[0] * mix),
    Math.round(base[1] * (1 - mix) + colors.raised[1] * mix),
    Math.round(base[2] * (1 - mix) + colors.raised[2] * mix),
    255,
  ];
}

const tint = (agent: SwarmAgent, colors: MapColors) =>
  awakeOrDim(agent, colors[LEVEL_COLOR[agent.level]], colors);

let deckEyes: ReturnType<typeof toDeckMesh> | null = null;

const deckMeshes = new Map<SwarmLevel, ReturnType<typeof toDeckMesh>>();
// SimpleMeshLayer compares its mesh by reference: one per level for the whole session.
function meshOf(level: SwarmLevel) {
  let mesh = deckMeshes.get(level);
  if (!mesh) {
    mesh = toDeckMesh(characterMesh(level));
    deckMeshes.set(level, mesh);
  }
  return mesh;
}

/**
 * The labels that fit: candidates in priority order, each dropped when its box would overlap one
 * already kept. Boxes are estimated on a flat projection of the camera (bearing turns it, pitch
 * squeezes the vertical), which is close enough to keep names from piling up.
 */
function placeLabels(candidates: Node[], frame: MapFrame, mpp: number, minLevel: number): Node[] {
  const turn = (frame.bearing * Math.PI) / 180;
  const squeeze = Math.max(0.35, Math.cos((frame.pitch * Math.PI) / 180));
  const cos = Math.cos((22.9 * Math.PI) / 180);
  const kept: { x: number; y: number; half: number; node: Node }[] = [];
  for (const node of candidates) {
    if (LABEL_RANK[node.agent.level] < minLevel) continue;
    const east = (node.agent.lng * cos * 111_320) / mpp;
    const north = (node.agent.lat * 111_320) / mpp;
    const x = east * Math.cos(turn) - north * Math.sin(turn);
    // Higher ranks float higher: lift the box by the altitude tier, seen through the tilt.
    const lift = ALTITUDE_PX[node.agent.level] * Math.sin((frame.pitch * Math.PI) / 180);
    const y = (east * Math.sin(turn) + north * Math.cos(turn)) * squeeze + lift;
    const half = node.agent.label.length * 3.6 + 8;
    if (kept.some((box) => Math.abs(box.x - x) < box.half + half && Math.abs(box.y - y) < 22)) {
      continue;
    }
    kept.push({ x, y, half, node });
  }
  return kept.map((box) => box.node);
}

/** Lower is shown further out: regions always, corridors from mid zoom, lines close in. */
const LABEL_RANK: Record<SwarmLevel, number> = { regional: 3, rota: 2, linha: 1, veiculo: 0 };

/**
 * The deck.gl layers that draw the agents and their messages. Called on every frame the map
 * draws. Every layer id starts with "swarm-". With `focusId` (a `SwarmAgent.id`), that agent's
 * branch of the tree is lit over the rest, dimmed (see `lightBranch`).
 */
export function swarmLayers(swarm: Swarm, frame: MapFrame, focusId: string | null = null): Layer[] {
  const ready = prepare(swarm);
  const tier = frame.zoom >= NEAR_ZOOM ? "near" : frame.zoom >= MID_ZOOM ? "mid" : "far";
  const band = ready[tier];
  const mpp = metersPerPixel(frame.zoom);
  // Close in there is room on screen: the characters grow up to 60 percent past zoom 12.
  const grow = 1 + 0.6 * Math.min(1, Math.max(0, (frame.zoom - 12) / 3));
  const still = frame.reducedMotion;
  const t = frame.timeMs;

  // Positions for this frame, written into the nodes' own arrays.
  for (const node of band.nodes) {
    const { agent } = node;
    if (agent.vehicleId) {
      const at = frame.vehiclePosition(agent.vehicleId);
      node.pos[0] = at ? at[0] : agent.lng;
      node.pos[1] = at ? at[1] : agent.lat;
    } else {
      node.pos[0] = agent.lng;
      node.pos[1] = agent.lat;
    }
    const bob = still ? 0 : Math.sin((t / BOB_MS + node.phase) * Math.PI * 2) * BOB_PX * mpp;
    node.pos[2] = Math.max(ALTITUDE_M[agent.level], ALTITUDE_PX[agent.level] * mpp) + bob;
  }
  for (const packet of band.packets) {
    // Eased along the link: it leaves gently and lands gently. Held at the middle when still.
    const u = still ? 0.5 : fract(t / TRIP_MS + packet.phase);
    const e = u * u * (3 - 2 * u);
    const a = packet.from.pos;
    const b = packet.to.pos;
    packet.pos[0] = a[0] + (b[0] - a[0]) * e;
    packet.pos[1] = a[1] + (b[1] - a[1]) * e;
    packet.pos[2] = a[2] + (b[2] - a[2]) * e;
  }

  // Characters look at the camera, which sits opposite the way it faces.
  const yaw = 180 - frame.bearing;
  const colors = frame.colors;
  const layers: Layer[] = [];

  layers.push(
    new LineLayer<Link>({
      id: "swarm-links",
      data: band.links,
      getSourcePosition: (link) => link.child.pos,
      getTargetPosition: (link) => link.parent.pos,
      // City-wide the links are a faint web; close in an alarmed link takes its state color.
      getColor: (link) =>
        link.child.agent.awake && link.child.agent.state !== "ok"
          ? ([...stateColor(link.child.agent, colors), tier === "far" ? 80 : 130] as [
              number,
              number,
              number,
              number,
            ])
          : ([...colors.fg, tier === "far" ? 22 : 36] as [number, number, number, number]),
      getWidth: (link) => (tier !== "far" && link.child.agent.awake ? 1.25 : 0.75),
      widthUnits: "pixels",
      updateTriggers: {
        getSourcePosition: t,
        getTargetPosition: t,
        getColor: [colors, tier],
        getWidth: tier,
      },
    }),
  );

  for (const level of SWARM_LEVELS) {
    const data = band.byLevel[level];
    if (!data.length) continue;
    layers.push(
      new SimpleMeshLayer<Node>({
        id: `swarm-agents-${level}`,
        data,
        mesh: meshOf(level),
        sizeScale: mpp * grow,
        getPosition: (node) => node.pos,
        getOrientation: [0, yaw, 0],
        getScale: (node) => {
          const size = SIZE_PX[level] * (still ? 1 : 1 + 0.22 * bump(node, t));
          return [size, size, size];
        },
        getColor: (node) => tint(node.agent, colors),
        pickable: true,
        updateTriggers: { getPosition: t, getScale: t, getColor: colors },
      }),
    );
    if (!WHITE_EYES.includes(level)) continue;
    deckEyes ??= toDeckMesh(characterEyes());
    layers.push(
      new SimpleMeshLayer<Node>({
        id: `swarm-eyes-${level}`,
        data,
        mesh: deckEyes,
        sizeScale: mpp * grow,
        getPosition: (node) => node.pos,
        getOrientation: [0, yaw, 0],
        getScale: (node) => {
          const size = SIZE_PX[level] * (still ? 1 : 1 + 0.22 * bump(node, t));
          return [size, size, size];
        },
        getColor: (node) => awakeOrDim(node.agent, colors.paper, colors),
        updateTriggers: { getPosition: t, getScale: t, getColor: colors },
      }),
    );
  }

  layers.push(
    new ScatterplotLayer<Packet>({
      id: "swarm-messages",
      data: band.packets,
      getPosition: (packet) => packet.pos,
      billboard: true,
      radiusUnits: "pixels",
      lineWidthUnits: "pixels",
      stroked: true,
      filled: true,
      // A report is a solid dot, a query an open ring, a directive a solid dot with a ring.
      getRadius: (packet) => (packet.message.kind === "relatorio" ? 3.5 : 5),
      getFillColor: (packet) =>
        packet.message.kind === "consulta"
          ? [0, 0, 0, 0]
          : packet.message.kind === "diretiva"
            ? [...colors.fg, 255]
            : [...colors.accent, 255],
      getLineColor: (packet) =>
        packet.message.kind === "relatorio" ? [...colors.bg, 200] : [...colors.accent2, 255],
      getLineWidth: (packet) => (packet.message.kind === "relatorio" ? 1 : 2),
      pickable: true,
      parameters: { depthCompare: "always" },
      updateTriggers: { getPosition: t, getFillColor: colors, getLineColor: colors },
    }),
  );

  const minLevel = frame.zoom >= NEAR_ZOOM ? 1 : frame.zoom >= CORRIDOR_LABEL_ZOOM ? 2 : 3;
  const cameraKey = `${tier}:${minLevel}:${frame.zoom.toFixed(1)}:${Math.round(frame.bearing / 5)}:${Math.round(frame.pitch / 5)}`;
  if (ready.placed?.key !== cameraKey) {
    ready.placed = { key: cameraKey, labels: placeLabels(band.labels, frame, mpp, minLevel) };
  }
  const labels = ready.placed.labels;
  layers.push(
    new TextLayer<Node>({
      id: "swarm-labels",
      data: labels,
      characterSet: "auto",
      fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
      fontWeight: 600,
      getText: (node) => node.agent.label,
      getPosition: (node) => [
        node.pos[0],
        node.pos[1],
        node.pos[2] + SIZE_PX[node.agent.level] * mpp * grow * 1.15,
      ],
      getSize: (node) => (node.agent.level === "regional" ? 13 : 11.5),
      sizeUnits: "pixels",
      getColor: [...colors.fg, 255],
      getTextAnchor: "middle",
      getAlignmentBaseline: "bottom",
      getPixelOffset: [0, -4],
      background: true,
      getBackgroundColor: [...colors.raised, 225],
      backgroundPadding: [6, 3],
      parameters: { depthCompare: "always" },
      updateTriggers: { getPosition: t, getColor: colors, getBackgroundColor: colors },
    }),
  );
  // Also with no pick: a branch just let go fades out there.
  return lightBranch(layers, swarm, frame, focusId, { band, mpp, grow, yaw, minLevel, cameraKey });
}

// The lit branch: one agent picked. Its chain of command (from the regional agent down to it) and
// its direct subordinates are drawn again at full strength over the rest of the tree, which dims,
// with a halo at the agent itself. Lit agents the zoom band leaves out (a sleeping line city-wide,
// a sleeping vehicle helper) are drawn anyway. What depends only on (swarm, agent id) is built
// once and kept; the swarm is replaced on every reading, so the branch is found again by id.

/** How strongly the rest of the tree shows while a branch is lit. */
const DIM_OPACITY = 0.3;
const DIM_LABEL_OPACITY = 0.55;
/** Direct subordinates drawn lit at most, most urgent first. */
const MAX_LIT_CHILDREN = 80;
/** A lit character stands a little larger than its dimmed copy, which it covers. */
const LIT_SCALE = 1.12;
const PICKED_SCALE = 1.3;
/** One beat of the halo's pulse. */
const HALO_MS = 1800;
/** The lit branch and the dimming fade in and out over this, instead of popping. */
const FADE_MS = 200;

/**
 * Where the fades stand for one map. `drawn` is the branch on screen, which may still be fading
 * out after the pick moved on: a new branch only starts once the old one is gone.
 */
type Fade = { drawn: string | null; lit: number; dim: number; at: number };

// Keyed by the map's frame object, which each map keeps for its whole life (traffic-map.tsx).
const fades = new WeakMap<MapFrame, Fade>();

const smooth = (u: number) => u * u * (3 - 2 * u);
const approach = (value: number, target: number, step: number) =>
  value < target ? Math.min(target, value + step) : Math.max(target, value - step);

/** Moves the fades one frame toward `wanted` (an agent the swarm has, or null). */
function stepFade(frame: MapFrame, wanted: string | null): Fade {
  let fade = fades.get(frame);
  if (!fade) {
    fade = { drawn: null, lit: 0, dim: 0, at: frame.timeMs };
    fades.set(frame, fade);
  }
  // Clamped: the first frame after a pause does not jump the fade to its end.
  const dt = Math.min(100, Math.max(0, frame.timeMs - fade.at));
  fade.at = frame.timeMs;
  // Held still under reduced motion: the state changes at once.
  const step = frame.reducedMotion ? 1 : dt / FADE_MS;
  if (fade.drawn !== wanted && fade.lit <= 0) fade.drawn = wanted;
  fade.lit = approach(fade.lit, fade.drawn !== null && fade.drawn === wanted ? 1 : 0, step);
  fade.dim = approach(fade.dim, wanted !== null ? 1 : 0, step);
  if (fade.drawn !== wanted && fade.lit <= 0) fade.drawn = wanted;
  return fade;
}

type Halo = { pulse: boolean; pos: [number, number, number] };

type Focus = {
  id: string;
  /** The picked agent's own node. */
  node: Node;
  /** Top first, the picked agent last. */
  lineage: Node[];
  children: Node[];
  /** Lineage, then children: every node placed and drawn lit. */
  lit: Node[];
  litIds: Set<string>;
  childIds: Set<string>;
  byLevel: Record<SwarmLevel, Node[]>;
  /** The links along the lineage first (`lineageLinks` of them), then those to the children. */
  links: Link[];
  lineageLinks: number;
  packets: Packet[];
  /** The halo, without and with its pulse. Empty for a vehicle helper (its vehicle is ringed). */
  haloStill: Halo[];
  haloMoving: Halo[];
  /** The labels kept after collisions for one camera: the lit ones and the rest. */
  placed: { key: string; lit: Node[]; others: Node[] } | null;
};

const focuses = new WeakMap<Swarm, Focus>();

/** The lit branch of one agent in one swarm, or null when the swarm has no such agent. */
function focusOf(swarm: Swarm, id: string): Focus | null {
  const kept = focuses.get(swarm);
  if (kept?.id === id) return kept;
  const branch = branchIds(swarm, id);
  if (!branch) return null;
  const index = indexSwarm(swarm);
  // Nodes of its own, so the branch does not depend on what the zoom band draws.
  const nodes = new Map<string, Node>();
  const nodeOf = (agentId: string): Node[] => {
    const agent = index.byId.get(agentId);
    if (!agent) return [];
    const incoming = (index.receivedBy.get(agentId) ?? []).slice(0, 4).map((m) => hashPhase(m.id));
    const node: Node = {
      agent,
      pos: [agent.lng, agent.lat, 0],
      phase: hashPhase(agentId),
      incoming,
      parent: null,
    };
    nodes.set(agentId, node);
    return [node];
  };
  const lineage = branch.lineage.flatMap(nodeOf);
  const children = branch.children.slice(0, MAX_LIT_CHILDREN).flatMap(nodeOf);
  const node = lineage[lineage.length - 1];
  if (!node) return null;
  for (const item of nodes.values()) {
    item.parent = item.agent.parent ? (nodes.get(item.agent.parent) ?? null) : null;
  }
  const lit = [...lineage, ...children];
  const byLevel: Record<SwarmLevel, Node[]> = { veiculo: [], linha: [], rota: [], regional: [] };
  for (const item of lit) byLevel[item.agent.level].push(item);
  const links: Link[] = [];
  for (let i = 1; i < lineage.length; i++)
    links.push({ child: lineage[i], parent: lineage[i - 1] });
  const lineageLinks = links.length;
  for (const child of children) links.push({ child, parent: node });
  // A message only travels between a superior and a subordinate, so one between two lit nodes
  // runs along a lit link. Same phase as its dimmed copy: they move as one.
  const packets: Packet[] = [];
  for (const from of lit) {
    for (const message of index.sentBy.get(from.agent.id) ?? []) {
      const to = nodes.get(message.to);
      if (to) packets.push({ message, from, to, phase: hashPhase(message.id), pos: [0, 0, 0] });
    }
  }
  const steady: Halo = { pulse: false, pos: [0, 0, 0] };
  const pulse: Halo = { pulse: true, pos: steady.pos };
  const ringed = node.agent.level !== "veiculo";
  const focus: Focus = {
    id,
    node,
    lineage,
    children,
    lit,
    litIds: new Set(lit.map((item) => item.agent.id)),
    childIds: new Set(children.map((item) => item.agent.id)),
    byLevel,
    links,
    lineageLinks,
    packets,
    haloStill: ringed ? [steady] : [],
    haloMoving: ringed ? [steady, pulse] : [],
    placed: null,
  };
  focuses.set(swarm, focus);
  return focus;
}

/** Where a node stands on this frame: the same rule as the band's own loop in `swarmLayers`. */
function stand(node: Node, frame: MapFrame, mpp: number) {
  const { agent } = node;
  const at = agent.vehicleId ? frame.vehiclePosition(agent.vehicleId) : undefined;
  node.pos[0] = at ? at[0] : agent.lng;
  node.pos[1] = at ? at[1] : agent.lat;
  const bob = frame.reducedMotion
    ? 0
    : Math.sin((frame.timeMs / BOB_MS + node.phase) * Math.PI * 2) * BOB_PX * mpp;
  node.pos[2] = Math.max(ALTITUDE_M[agent.level], ALTITUDE_PX[agent.level] * mpp) + bob;
}

type View = {
  band: Band;
  mpp: number;
  grow: number;
  yaw: number;
  minLevel: number;
  cameraKey: string;
};

/**
 * The swarm's layers with one agent's branch lit: the band's own layers dimmed, then the lineage
 * and the children drawn again on top, their links in the accent color and a halo at the agent.
 * The lineage is always named, ahead of the collision pass. Unchanged for an unknown agent.
 */
function lightBranch(
  layers: Layer[],
  swarm: Swarm,
  frame: MapFrame,
  focusId: string | null,
  view: View,
): Layer[] {
  const wanted = focusId && indexSwarm(swarm).byId.has(focusId) ? focusId : null;
  const fade = focusId || fades.has(frame) ? stepFade(frame, wanted) : null;
  if (!fade || (fade.drawn === null && fade.dim <= 0)) return layers;
  const dimmed = smooth(fade.dim);
  const shown = smooth(fade.lit);
  const dimOpacity = 1 + (DIM_OPACITY - 1) * dimmed;
  const focus = fade.drawn ? focusOf(swarm, fade.drawn) : null;
  if (!focus) {
    const labelOpacity = 1 + (DIM_LABEL_OPACITY - 1) * dimmed;
    return layers.map(
      (layer) =>
        layer.clone({ opacity: layer.id === "swarm-labels" ? labelOpacity : dimOpacity }) as Layer,
    );
  }
  const { mpp, grow, yaw } = view;
  const colors = frame.colors;
  const still = frame.reducedMotion;
  const t = frame.timeMs;

  for (const node of focus.lit) stand(node, frame, mpp);
  for (const packet of focus.packets) {
    const u = still ? 0.5 : fract(t / TRIP_MS + packet.phase);
    const e = u * u * (3 - 2 * u);
    const a = packet.from.pos;
    const b = packet.to.pos;
    packet.pos[0] = a[0] + (b[0] - a[0]) * e;
    packet.pos[1] = a[1] + (b[1] - a[1]) * e;
    packet.pos[2] = a[2] + (b[2] - a[2]) * e;
  }
  const picked = focus.node;
  const halo = still ? focus.haloStill : focus.haloMoving;
  const pickedSize = SIZE_PX[picked.agent.level] * PICKED_SCALE;
  if (halo.length) {
    // Around the character's middle, which is drawn `pickedSize` pixels tall.
    halo[0].pos[0] = picked.pos[0];
    halo[0].pos[1] = picked.pos[1];
    halo[0].pos[2] = picked.pos[2] + pickedSize * mpp * grow * 0.5;
  }

  // Labels: the lineage first and always, then the children where they fit (one rank below what
  // the band names), then the band's own candidates.
  if (focus.placed?.key !== view.cameraKey) {
    const childRank = Math.max(1, view.minLevel - 1);
    const candidates = [
      ...focus.lineage,
      ...focus.children.filter((node) => LABEL_RANK[node.agent.level] >= childRank),
      ...view.band.labels.filter(
        (node) => LABEL_RANK[node.agent.level] >= view.minLevel && !focus.litIds.has(node.agent.id),
      ),
    ];
    const kept = placeLabels(candidates, frame, mpp, 0);
    focus.placed = {
      key: view.cameraKey,
      lit: [...focus.lineage, ...kept.filter((node) => focus.childIds.has(node.agent.id))],
      others: kept.filter((node) => !focus.litIds.has(node.agent.id)),
    };
  }
  const placed = focus.placed;

  const out: Layer[] = [];
  let messages: ScatterplotLayer<Packet> | undefined;
  let labels: TextLayer<Node> | undefined;
  for (const layer of layers) {
    if (layer.id === "swarm-messages") messages = layer as ScatterplotLayer<Packet>;
    if (layer.id === "swarm-labels") {
      labels = layer as TextLayer<Node>;
      // A crossfade from the band's own names to those left beside the lit ones.
      if (dimmed < 1) out.push(layer.clone({ opacity: 1 - dimmed }) as Layer);
      if (dimmed > 0) {
        out.push(
          layer.clone({
            id: "swarm-labels-rest",
            data: placed.others,
            opacity: DIM_LABEL_OPACITY * dimmed,
          }) as Layer,
        );
      }
    } else {
      out.push(layer.clone({ opacity: dimOpacity }) as Layer);
    }
  }
  // Fully faded out (between one branch and the next): only the dimmed tree.
  if (shown <= 0) return out;

  const lineageColor: [number, number, number, number] = [...colors.accent, 255];
  const childColor: [number, number, number, number] = [...colors.accent, 150];
  out.push(
    new LineLayer<Link>({
      id: "swarm-links-lit",
      data: focus.links,
      getSourcePosition: (link) => link.child.pos,
      getTargetPosition: (link) => link.parent.pos,
      getColor: (_link, { index }) => (index < focus.lineageLinks ? lineageColor : childColor),
      getWidth: (_link, { index }) => (index < focus.lineageLinks ? 3 : 1.5),
      widthUnits: "pixels",
      opacity: shown,
      updateTriggers: {
        getSourcePosition: t,
        getTargetPosition: t,
        getColor: [colors, focus.id],
        getWidth: focus.id,
      },
    }),
  );

  for (const level of SWARM_LEVELS) {
    const data = focus.byLevel[level];
    if (!data.length) continue;
    // "swarm-agents-" in front: picked and described like the band's own characters.
    out.push(
      new SimpleMeshLayer<Node>({
        id: `swarm-agents-lit-${level}`,
        data,
        mesh: meshOf(level),
        sizeScale: mpp * grow,
        getPosition: (node) => node.pos,
        getOrientation: [0, yaw, 0],
        getScale: (node) => {
          const base = SIZE_PX[level] * (node === picked ? PICKED_SCALE : LIT_SCALE);
          const size = base * (still ? 1 : 1 + 0.22 * bump(node, t));
          return [size, size, size];
        },
        getColor: (node) => tint(node.agent, colors),
        pickable: true,
        opacity: shown,
        updateTriggers: { getPosition: t, getScale: t, getColor: colors },
      }),
    );
  }

  if (halo.length) {
    const radius = pickedSize * grow * 0.62 + 6;
    const beat = fract(t / HALO_MS);
    out.push(
      new ScatterplotLayer<Halo>({
        id: "swarm-focus-halo",
        data: halo,
        getPosition: (ring) => ring.pos,
        billboard: true,
        radiusUnits: "pixels",
        lineWidthUnits: "pixels",
        stroked: true,
        filled: false,
        getRadius: (ring) => (ring.pulse ? radius * (1 + 0.7 * beat) : radius),
        getLineColor: (ring) =>
          ring.pulse ? [...colors.accent, Math.round(200 * (1 - beat))] : [...colors.accent, 255],
        getLineWidth: (ring) => (ring.pulse ? 1.5 : 2),
        opacity: shown,
        parameters: { depthCompare: "always" },
        updateTriggers: {
          getPosition: t,
          getRadius: [t, radius],
          getLineColor: [colors, t],
        },
      }),
    );
  }

  // The lit messages and names reuse the band's own drawing, at full strength.
  if (messages && focus.packets.length) {
    out.push(
      messages.clone({
        id: "swarm-messages-lit",
        data: focus.packets,
        pickable: false,
        opacity: shown,
      }) as Layer,
    );
  }
  if (labels) {
    out.push(
      labels.clone({
        id: "swarm-labels-lit",
        data: placed.lit,
        getSize: (node) => (node === picked ? 13.5 : node.agent.level === "regional" ? 13 : 12),
        getBorderColor: [...colors.accent, 255],
        getBorderWidth: (node) => (node === picked ? 2 : 1),
        opacity: shown,
      }) as Layer,
    );
  }
  return out;
}

/**
 * The id of the agent a click or hover picked on one of the swarm's layers, or null: an agent's
 * character, or a message packet (its sender).
 */
export function pickedAgentId({ layer, object }: PickingInfo): string | null {
  if (!layer || !object) return null;
  if (layer.id.startsWith("swarm-agents-")) return (object as Node).agent.id;
  if (layer.id === "swarm-messages") return (object as Packet).from.agent.id;
  return null;
}

const LEVEL_NAME: Record<SwarmLevel, string> = {
  veiculo: "Agente de veículo",
  linha: "Agente de linha",
  rota: "Agente de corredor",
  regional: "Agente regional",
};
const STATE_NAME: Record<SwarmState, string> = {
  ok: "normal",
  atencao: "atenção",
  critico: "crítico",
};
const KIND_NAME: Record<SwarmMessage["kind"], string> = {
  relatorio: "Relatório",
  consulta: "Consulta",
  diretiva: "Diretiva",
};

/** "regra", "simulacao" or "llm:<model>", in words. */
export const authorName = (author: string) =>
  author === "regra"
    ? "regra (sem modelo)"
    : author === "simulacao"
      ? "simulação (sem modelo)"
      : author.startsWith("llm:")
        ? author.slice(4)
        : author;

const STATE_TINT: Record<SwarmState, string> = {
  ok: "var(--success)",
  atencao: "var(--warning)",
  critico: "var(--danger)",
};

/** The card for a picked object of a "swarm-" layer (map-tip.ts), or null. */
export function swarmTooltip(info: PickingInfo) {
  const { layer, object } = info;
  if (!layer || !object || !layer.id.startsWith("swarm-")) return null;
  if (layer.id === "swarm-messages") {
    const { message, from, to } = object as Packet;
    return mapTip({
      // A report goes up to the superior; a query or a directive comes down.
      icon: message.kind === "relatorio" ? "sobe" : "desce",
      tint: `var(--agent-${from.agent.level})`,
      kicker: KIND_NAME[message.kind],
      title: `${from.agent.label} → ${to.agent.label}`,
      facts: [{ text: STATE_NAME[message.state], dot: STATE_TINT[message.state] }],
      body: message.text,
    });
  }
  if (!layer.id.startsWith("swarm-agents-")) return null;
  const { agent } = object as Node;
  return mapTip({
    icon: "agente",
    tint: `var(--agent-${agent.level})`,
    kicker: LEVEL_NAME[agent.level],
    title: agent.label,
    facts: [
      { text: STATE_NAME[agent.state], dot: STATE_TINT[agent.state] },
      ...(agent.awake ? [] : [{ text: "dormindo" }]),
    ],
    body: agent.summary,
    note: `Autor: ${authorName(agent.author)}`,
  });
}
