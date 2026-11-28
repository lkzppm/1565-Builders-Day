"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Toggle, ToggleGroup, ToggleIcon } from "@ui-sdk/react/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import {
  type ComponentType,
  type ReactNode,
  type SVGProps,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  BotIcon,
  BrtIcon,
  BusIcon,
  CongestionIcon,
  MetroIcon,
  RegionsIcon,
  RouteIcon,
} from "@/components/ui/icons";
import type { MapHighlight } from "@/lib/agent/events";
import type { Opcao, Place } from "@/lib/cidadao/types";
import { indexSwarm } from "@/lib/swarm/tree";
import type { Swarm } from "@/lib/swarm/types";
import { type BusLinePath, loadBusLines } from "@/lib/traffic/bus-lines";
import { SECTIONS, type SectionId } from "@/lib/traffic/sections";
import { METRO_ATTRIBUTION, SMTR_ATTRIBUTION } from "@/lib/traffic/smtr-attribution";
import type { TrafficCell, TrafficSnapshot } from "@/lib/traffic/types";
import type { MapFocus, MapSpotlight } from "@/lib/traffic/view";
import { useRetained } from "@/lib/use-retained";
import { MAP_LAYERS, type MapFrame, type MapLayerId } from "./frame";
import { buildMapStyle, type MapColors, readMapColors } from "./map-style";
import { MetroFrame } from "./metro-frame";
import { pickedAgentId, swarmLayers, swarmTooltip } from "./swarm/swarm-layers";
import { pickedVehicleId, trafficLayers, trafficTooltip } from "./traffic-layers";
import { tripLayerCache } from "./trip-layers";
import { metersPerPixel, VehicleMotion } from "./vehicle-motion";

type Props = {
  snapshot: TrafficSnapshot | null;
  /** Show only this line's vehicles (and no congestion columns). */
  line?: string | null;
  /** Labeled pins; the camera moves to fit them whenever they change. */
  highlights?: MapHighlight[];
  initialSection?: SectionId;
  /** The agent tree to draw (components/map/swarm). Without it the "agentes" layer is not offered. */
  swarm?: Swarm | null;
  /** The layers that start switched on. Default: all of them but the regions. */
  defaultLayers?: readonly MapLayerId[];
  /** Controlled layers: with this, the map shows exactly these and reports every toggle. */
  layers?: readonly MapLayerId[];
  onLayersChange?: (next: MapLayerId[]) => void;
  /** Where the camera should go (lib/traffic/view.ts): a new object flies there smoothly. */
  focus?: MapFocus | null;
  /** A problem the screen points at (lib/traffic/view.ts): pins, a lit branch and one flight. */
  spotlight?: MapSpotlight | null;
  /** How the map's own controls are arranged: the bottom dock (default) or floating corners. */
  chrome?: "dock" | "floating";
  /** The vehicle picked (a bus, a BRT or an estimated train's id): the camera follows it. */
  selected?: string | null;
  /** Called with a vehicle's id when it is clicked on the map. */
  onSelect?: (vehicleId: string | null) => void;
  /**
   * The swarm agent picked (a `SwarmAgent.id`): its branch of the tree is lit on the map, and the
   * camera goes to it unless a vehicle is picked too (then the camera stays with the vehicle).
   */
  selectedAgent?: string | null;
  /** Called with a swarm agent's id when its character is clicked on the map. */
  onSelectAgent?: (agentId: string) => void;
  /**
   * Room, in rem, that a panel takes at the map's right edge: the camera centers what it focuses
   * in what is left. 0 or absent: the whole map.
   */
  insetRight?: number;
  /** The person's position: a dot, with its accuracy ring when the browser gave one. */
  origin?: Place | null;
  /** Where the person is going: a pin with its label. */
  destination?: Place | null;
  /**
   * The trip option to draw. While it is set only its lines' vehicles are drawn (it overrides
   * `line`), and the network and the congestion columns step back. It does not move the camera.
   */
  trip?: Opcao | null;
  /** A click on the map itself, not on a vehicle. A drag is not a click. */
  onMapClick?: (at: LngLat) => void;
  /** Marking a spot by hand: a crosshair, and a click on a vehicle counts as a map click. */
  picking?: boolean;
  /** Panels drawn over the map. */
  children?: ReactNode;
  /** The screen's own controls, stacked above the map's zoom buttons at the bottom right. */
  corner?: ReactNode;
  /**
   * A control of the screen's own, just below the sections ("Trecho da cidade"), moving with them.
   * Floating chrome only; absent, nothing changes.
   */
  sectionsAddon?: ReactNode;
  /**
   * A phone: trade detail for speed. The map draws at most LITE_PIXEL_RATIO device pixels per CSS
   * pixel, the moving layers are rebuilt about 15 times a second instead of on every frame (the
   * camera itself still moves at full rate), the buildings rise only from zoom 15, and vehicles
   * are dots until then.
   */
  lite?: boolean;
};

export const LAYER_LABELS: Record<MapLayerId, string> = {
  onibus: "Ônibus",
  brt: "BRT",
  metro: "Metrô",
  trajetos: "Trajetos",
  lentidao: "Lentidão",
  regioes: "Regiões",
  agentes: "Agentes",
};

// The longer meaning of each layer, shown on hover and focus. The event rules forbid passing an
// estimate as live, so the metro and the planned paths say what they are here.
export const LAYER_HINTS: Record<MapLayerId, string> = {
  onibus: "Ônibus ao vivo, pelo GPS",
  brt: "BRT ao vivo, pelo GPS",
  metro: "Metrô: posição estimada pela grade horária",
  trajetos: "Trajetos: trajeto planejado das linhas",
  lentidao: "Lentidão: onde ônibus e BRT andam devagar",
  // A split of straight cuts that the agents work by: it must not pass for the city's limits.
  regioes: "Regiões operacionais do RioWay: divisão aproximada, não é o limite oficial",
  agentes: "Agentes: o enxame que vigia a cidade",
};

export const LAYER_ICONS: Record<MapLayerId, ComponentType<SVGProps<SVGSVGElement>>> = {
  onibus: BusIcon,
  brt: BrtIcon,
  metro: MetroIcon,
  trajetos: RouteIcon,
  lentidao: CongestionIcon,
  regioes: RegionsIcon,
  agentes: BotIcon,
};

// Room the floating controls take at each edge, in rem: a focused place lands clear of them.
// The bottom clears the search bar with its result card open (about 20rem; up to 45dvh on a phone).
const FOCUS_PADDING = {
  wide: { top: 9, bottom: 21, left: 4, right: 4 },
  phone: { top: 8, bottom: 0, left: 1.5, right: 1.5 },
};
const FOCUS_MS = 1400;

// The regions are a reference drawing, asked for on purpose: every other layer starts on.
const DEFAULT_LAYERS = MAP_LAYERS.filter((id) => id !== "regioes");

// The vehicle panel's width plus the gap at the screen's edge (styles/map.css: --side-width).
const SIDE_REM = 23;
const NO_PADDING = { top: 0, bottom: 0, left: 0, right: 0 };

type Padding = typeof NO_PADDING;

/** The root font size in px: the rem the panels are measured in. */
const rootRem = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

// Room around a picked agent's branch when the camera fits it, in rem, on a wide screen: the
// header and the controls at the top, the legend at the bottom, the layer rail at the right, and
// past the inspector at the left (SIDE_REM) room for the names drawn beside the characters. A
// phone uses FOCUS_PADDING.phone and the bottom half.
const AGENT_PADDING = { top: 9, bottom: 5, left: 3, right: 9 };
// The ease that re-centers the view when a side panel opens or closes at the right.
const INSET_MS = 280;

/** Room for what floats over the map while an agent's branch is in view. */
function agentPadding(instance: MapLibreMap): Padding {
  const host = instance.getContainer();
  const rem = rootRem();
  if (host.clientWidth < 640) {
    const room = FOCUS_PADDING.phone;
    return {
      top: room.top * rem,
      bottom: host.clientHeight / 2,
      left: room.left * rem,
      right: room.right * rem,
    };
  }
  return {
    top: AGENT_PADDING.top * rem,
    bottom: AGENT_PADDING.bottom * rem,
    left: (SIDE_REM + AGENT_PADDING.left) * rem,
    right: AGENT_PADDING.right * rem,
  };
}

/**
 * What the camera fits for a picked agent: the agent, its direct superior and its direct
 * subordinates (a region and its corridors, a corridor and its lines, a line and its vehicles).
 * Null when the swarm has no such agent yet.
 */
function agentBounds(swarm: Swarm, agentId: string): LngLatBounds | null {
  const index = indexSwarm(swarm);
  const agent = index.byId.get(agentId);
  if (!agent) return null;
  const bounds = new LngLatBounds([agent.lng, agent.lat], [agent.lng, agent.lat]);
  const parent = agent.parent ? index.byId.get(agent.parent) : undefined;
  if (parent) bounds.extend([parent.lng, parent.lat]);
  for (const child of index.childrenOf.get(agentId) ?? []) bounds.extend([child.lng, child.lat]);
  return bounds;
}

/**
 * The padding plus the side panel's room at the right (`insetRight`), recorded as applied: every
 * padding this component sets goes through here, so the panel's ease knows what to shift.
 */
function withInset(scene: Scene, instance: MapLibreMap, padding: Padding): Padding {
  scene.insetApplied = scene.inset;
  const right = padding.right + scene.inset * rootRem();
  // A narrow map gives up the room at the left before the view has none left.
  const width = instance.getContainer().clientWidth;
  const left = width - padding.left - right < 160 ? 0 : padding.left;
  return { ...padding, left, right };
}

const remPx = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

/** Room for the vehicle panel: at the left on a wide screen, the bottom half on a phone. */
function sidePadding(instance: MapLibreMap): Padding {
  const host = instance.getContainer();
  if (host.clientWidth < 640) return { ...NO_PADDING, bottom: host.clientHeight / 2 };
  return { ...NO_PADDING, left: SIDE_REM * remPx() };
}

/** Today's room for a searched place: the section switch, the layer rail and the search bar. */
function focusPadding(instance: MapLibreMap): Padding {
  const rem = remPx();
  const host = instance.getContainer();
  const phone = host.clientWidth < 640;
  const room = phone ? FOCUS_PADDING.phone : FOCUS_PADDING.wide;
  return {
    top: room.top * rem,
    bottom: phone ? host.clientHeight / 2 : room.bottom * rem,
    left: room.left * rem,
    right: room.right * rem,
  };
}

// The lite form (Props.lite). A phone's screen has up to 3 device pixels per CSS pixel: at 1.5 the
// map fills a quarter of them and still reads sharp at arm's length.
const LITE_PIXEL_RATIO = 1.5;
// Buses glide a few pixels a second: 15 rebuilds a second is as smooth to the eye as 60.
const LITE_FRAME_MS = 66;
const LITE_MESH_ZOOM = 15;

const litePixelRatio = () => Math.min(window.devicePixelRatio || 1, LITE_PIXEL_RATIO);

// A camera fit that leaves less than this share of the map free is worse than the fixed room.
const MIN_FREE = 0.4;
// On a phone the bars on top and the sheet at the bottom take most of the height by design: what
// is left between them, however short, is where the map shows.
const MIN_FREE_PHONE = 0.2;

/**
 * The room the screen's panels take, measured when the camera moves: from the top of the highest
 * element marked data-map-pad="bottom" down, down to the bottom of the lowest one marked "top", and
 * up to the right edge of the widest one marked "left". The right keeps `base`, and so does a side
 * with nothing marked; `atLeastBase` keeps
 * base as a floor (the vehicle card may still be fading in when the camera leaves). Hidden, empty or transparent elements do not count. Null
 * when nothing marked is showing, or when what is left free would be too small to read.
 */
function measuredPadding(
  instance: MapLibreMap,
  base: Padding,
  atLeastBase = false,
): Padding | null {
  const host = instance.getContainer();
  const root = host.closest(".traffic-map") ?? host;
  const box = host.getBoundingClientRect();
  const gap = remPx();
  let bottom = 0;
  let left = 0;
  let top = 0;
  for (const element of root.querySelectorAll<HTMLElement>("[data-map-pad]")) {
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    // An element on the move (a sheet sliding to another height) says how much it will cover.
    const size = Number(element.dataset.mapPadSize) || 0;
    if (element.dataset.mapPad === "bottom") {
      bottom = Math.max(bottom, (size || box.bottom - rect.top) + gap);
    } else if (element.dataset.mapPad === "left")
      left = Math.max(left, rect.right - box.left + gap);
    else if (element.dataset.mapPad === "top") top = Math.max(top, rect.bottom - box.top + gap);
  }
  if (!bottom && !left && !top) return null;
  const next = {
    top: atLeastBase ? Math.max(top, base.top) : top || base.top,
    right: base.right,
    bottom: atLeastBase ? Math.max(bottom, base.bottom) : bottom || base.bottom,
    left: atLeastBase ? Math.max(left, base.left) : left || base.left,
  };
  const freeWidth = box.width - next.left - next.right;
  const freeHeight = box.height - next.top - next.bottom;
  const minFreeHeight = box.width < 640 ? MIN_FREE_PHONE : MIN_FREE;
  if (freeWidth < box.width * MIN_FREE || freeHeight < box.height * minFreeHeight) return null;
  return next;
}

// A bus glides from where it is drawn to its newest fix over one polling period
// (components/map/use-traffic.ts), so it reaches the fix as the next reading lands.
const GLIDE_MS = 20_000;
// The shortest a model is drawn on screen, in CSS pixels, and how far a model may be blown up to
// get there: past that, models would cover whole blocks.
const BUS_MIN_PX = 16;
const CAR_MIN_PX = 12;
const MAX_SCALE = 8;
const CAR_MIN_WIDTH_PX = 6;

/** What the frame loop reads. Mutable on purpose: React state would re-render 60 times a second. */
type Scene = {
  motion: VehicleMotion;
  metro: MetroFrame;
  colors: MapColors | null;
  colorVersion: number;
  dataVersion: number;
  frame: number;
  line: string | null;
  layers: Set<MapLayerId>;
  swarm: Swarm | null | undefined;
  cells: TrafficCell[];
  busLines: BusLinePath[] | null;
  reduced: boolean;
  /** Wall clock the trains are placed at under reduced motion: moved on each reading only. */
  metroClock: number;
  dirty: boolean;
  lastZoom: number;
  /** The vehicle picked, ringed on the map. */
  selected: string | null;
  /** The camera flies to the picked vehicle on the next frame it can be found. */
  flyPending: boolean;
  /** The camera tracks the picked vehicle until the person moves the map by hand. */
  following: boolean;
  /** Tags the flight to the picked vehicle, so only its own end starts the following. */
  flyToken: number;
  /** Props.lite, and when the layers were last rebuilt under it. */
  lite: boolean;
  built: number;
  /** The swarm agent picked: its branch is lit. */
  agent: string | null;
  /** The side panel's room at the right, in rem (`insetRight`), and how much of it the padding has. */
  inset: number;
  insetApplied: number;
  origin: Place | null;
  destination: Place | null;
  trip: Opcao | null;
  /** The metro lines the trip rides: only their trains run while it is drawn. */
  tripMetro: ReadonlySet<string>;
  picking: boolean;
};

type LngLat = { lng: number; lat: number };

/**
 * The layers actually drawn. With a trip, its modes are on whatever the toggles say (it is what
 * was asked for), the other modes (the metro too: the planner rides buses and BRT only) are off,
 * and the network and the congestion step back.
 */
function drawnLayers(layers: readonly MapLayerId[], trip: Opcao | null): Set<MapLayerId> {
  if (!trip) return new Set(layers);
  const drawn = new Set<MapLayerId>(layers.filter((id) => id === "regioes" || id === "agentes"));
  for (const perna of trip.pernas) if (perna.tipo === "onibus") drawn.add(perna.modo ?? "onibus");
  return drawn;
}

export function TrafficMap({
  snapshot,
  line = null,
  highlights,
  spotlight = null,
  initialSection = "centro",
  swarm,
  defaultLayers,
  layers: controlled,
  onLayersChange,
  focus = null,
  chrome = "dock",
  selected = null,
  onSelect,
  selectedAgent = null,
  onSelectAgent,
  insetRight = 0,
  origin = null,
  destination = null,
  trip = null,
  onMapClick,
  picking = false,
  children,
  corner,
  sectionsAddon,
  lite = false,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const overlay = useRef<MapboxOverlay | null>(null);
  const [section, setSection] = useState<SectionId | null>(initialSection);
  const [cornerSlot, setCornerSlot] = useState<HTMLElement | null>(null);
  const [ownLayers, setOwnLayers] = useState<MapLayerId[]>(() => [
    ...(defaultLayers ?? DEFAULT_LAYERS),
  ]);
  const layers = controlled ?? ownLayers;
  const setLayers = (next: MapLayerId[]) => {
    if (!controlled) setOwnLayers(next);
    onLayersChange?.(next);
  };
  const start = useRef(initialSection);
  // What the map was last told about Props.lite: its pixel ratio and style were set for it.
  const liteApplied = useRef(false);
  const chromeAtStart = useRef(chrome);
  const layersLabel = useId();
  const [scene] = useState<Scene>(() => ({
    motion: new VehicleMotion(),
    metro: new MetroFrame(),
    colors: null,
    colorVersion: 0,
    dataVersion: 0,
    frame: 0,
    line: null,
    layers: new Set(controlled ?? defaultLayers ?? DEFAULT_LAYERS),
    swarm: undefined,
    cells: [],
    busLines: null,
    reduced: false,
    // Set in the effects: a render must not read the clock (Cache Components prerenders it).
    metroClock: 0,
    dirty: true,
    lastZoom: Number.NaN,
    selected: null,
    flyPending: false,
    following: false,
    flyToken: 0,
    lite: false,
    built: 0,
    agent: null,
    inset: insetRight,
    insetApplied: 0,
    origin: null,
    destination: null,
    trip: null,
    tripMetro: new Set(),
    picking: false,
  }));
  const offerAgents = swarm !== undefined;

  // The highlights the camera last moved to, so showing the route again does not fly again.
  const flown = useRef<MapHighlight[] | undefined>(undefined);
  const focused = useRef<MapFocus | null>(null);
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);
  const selectAgent = useRef(onSelectAgent);
  useEffect(() => {
    selectAgent.current = onSelectAgent;
  }, [onSelectAgent]);
  const mapClick = useRef(onMapClick);
  useEffect(() => {
    mapClick.current = onMapClick;
  }, [onMapClick]);

  // The map: created once and kept while its route is hidden (lib/use-retained.ts), so coming
  // back shows it as it was left instead of loading style, tiles and layers again. Restyled when
  // the theme flips, including while it was hidden. Its frame loop lives here too, and stops
  // while the route is hidden.
  useRetained(() => {
    const element = host.current;
    if (!element) return { show() {}, hide() {}, dispose() {} };
    setWorkerUrl("/maplibre/maplibre-gl-worker.mjs"); // scripts/copy-map-worker.mjs
    const first = readMapColors(element);
    let painted = first;
    scene.colors = first;
    scene.colorVersion += 1;
    scene.dirty = true;
    const view = SECTIONS.find((item) => item.id === start.current) ?? SECTIONS[0];
    liteApplied.current = scene.lite;
    const instance = new MapLibreMap({
      container: element,
      style: buildMapStyle(first, scene.lite),
      ...(scene.lite ? { pixelRatio: litePixelRatio() } : null),
      center: [...view.center],
      zoom: view.zoom,
      pitch: view.pitch,
      bearing: view.bearing,
      maxPitch: 75,
      // The municipality and a margin: nobody needs to fly to another continent.
      maxBounds: [
        [-44.2, -23.4],
        [-42.7, -22.4],
      ],
      locale: { "Map.Title": "Mapa 3D do trânsito do Rio de Janeiro" },
      attributionControl: {
        customAttribution: [SMTR_ATTRIBUTION, METRO_ATTRIBUTION],
        compact: true,
      },
    });
    instance.addControl(new NavigationControl({ visualizePitch: true }), "bottom-right");
    // A slot above the zoom buttons for the screen's own controls. MapLibre stacks it with its
    // own, so it keeps their alignment and gap at every width (bottom controls stack upward).
    const slot = document.createElement("div");
    slot.className = "maplibregl-ctrl map-corner-slot";
    instance.addControl({ onAdd: () => slot, onRemove: () => slot.remove() }, "bottom-right");
    setCornerSlot(slot);
    if (chromeAtStart.current === "floating") {
      // MapLibre opens the attribution on wide maps; floating chrome keeps the map clear and leaves
      // its (i) button to open it.
      const collapse = () =>
        element
          .querySelector(".maplibregl-compact-show")
          ?.classList.remove("maplibregl-compact-show");
      collapse();
      instance.once("load", collapse);
    }
    let cursor = "";
    const tripOf = tripLayerCache();
    const deck = new MapboxOverlay({
      layers: [],
      useDevicePixels: scene.lite ? litePixelRatio() : true,
      // deck.gl calls this for every click on the map, picked or not; MapLibre does not count a
      // drag as a click.
      onClick: (info) => {
        // An agent drawn over a vehicle wins: deck hands over the topmost object anyway.
        const agentId = !scene.picking && selectAgent.current ? pickedAgentId(info) : null;
        if (agentId) {
          selectAgent.current?.(agentId);
          return;
        }
        const id = scene.picking ? null : pickedVehicleId(info);
        if (id) {
          select.current?.(id);
          return;
        }
        if (!mapClick.current) return;
        const at = info.coordinate ?? instance.unproject([info.x, info.y]).toArray();
        mapClick.current({ lng: at[0], lat: at[1] });
      },
      onHover: (info) => {
        const next = scene.picking
          ? "crosshair"
          : pickedVehicleId(info) || (selectAgent.current && pickedAgentId(info))
            ? "pointer"
            : "";
        if (next === cursor) return;
        cursor = next;
        instance.getCanvas().style.cursor = next;
      },
      getTooltip: (info) =>
        info.layer?.id.startsWith("swarm-") ? swarmTooltip(info) : trafficTooltip(info),
    });
    instance.addControl(deck);
    map.current = instance;
    overlay.current = deck;

    // A hand on the map ends the following; the selection stays.
    const letGo = (event: { originalEvent?: unknown }) => {
      if (!event.originalEvent) return;
      scene.following = false;
      scene.flyToken += 1;
    };
    for (const type of ["dragstart", "zoomstart", "rotatestart", "pitchstart"] as const) {
      instance.on(type, letGo);
    }
    instance.on("moveend", (event) => {
      const token = (event as { followToken?: number }).followToken;
      if (token === scene.flyToken && scene.selected) scene.following = true;
    });
    const followCamera = { center: [0, 0] as [number, number] };
    const findPicked = (id: string) =>
      scene.motion.position(id) ??
      (scene.layers.has("metro") ? scene.metro.position(id) : undefined);

    const restyle = () => {
      const next = readMapColors(element);
      if (JSON.stringify(next) === JSON.stringify(painted)) return;
      painted = next;
      instance.setStyle(buildMapStyle(next, scene.lite));
      scene.colors = next;
      scene.colorVersion += 1;
      scene.dirty = true;
    };
    const theme = new MutationObserver(restyle);
    const scheme = matchMedia("(prefers-color-scheme: light)");

    const motionQuery = matchMedia("(prefers-reduced-motion: reduce)");
    const readMotion = () => {
      scene.reduced = motionQuery.matches;
      scene.metroClock = Date.now();
      scene.dirty = true;
    };

    // One loop for every animated layer. It rebuilds the deck layers only when something moved:
    // a bus still gliding, the trains (always running unless motion is reduced), the agents, a
    // zoom change (models are scaled by zoom) or new data.
    let raf = 0;
    let costSum = 0;
    let costFrames = 0;
    let lastTick = 0;
    let gapSum = 0;
    const frame: MapFrame = {
      timeMs: 0,
      zoom: 0,
      bearing: 0,
      pitch: 0,
      reducedMotion: false,
      colors: first,
      vehiclePosition: (id) => {
        const mode = scene.motion.modeOf(id);
        if (mode) return scene.layers.has(mode) ? scene.motion.position(id) : undefined;
        return scene.layers.has("metro") ? scene.metro.position(id) : undefined;
      },
    };
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const colors = scene.colors;
      if (!colors) return;
      // Lite: unless something was asked for (a reading, a pick, a toggle), wait out the interval.
      if (scene.lite && !scene.dirty && now - scene.built < LITE_FRAME_MS) return;
      scene.built = now;
      const zoom = instance.getZoom();
      const gliding = scene.motion.step(now);
      const agents = Boolean(scene.swarm) && scene.layers.has("agentes");
      const running = !scene.reduced && (scene.layers.has("metro") || agents);
      if (!scene.dirty && !gliding && !running && zoom === scene.lastZoom) return;
      const began = performance.now();
      scene.dirty = false;
      scene.lastZoom = zoom;
      scene.frame += 1;
      const mpp = metersPerPixel(zoom, instance.getCenter().lat);
      const vehicleScale = Math.min(MAX_SCALE, Math.max(1, (BUS_MIN_PX * mpp) / 12));
      const carScale = Math.min(3, Math.max(1, (CAR_MIN_PX * mpp) / 22));
      const carWidth = Math.min(4, Math.max(1, (CAR_MIN_WIDTH_PX * mpp) / (3.1 * carScale)));
      if (scene.layers.has("metro")) {
        // Metro lines are "L1", "L2", "L4": a bus line picked hides every train.
        scene.metro.update(
          scene.reduced ? scene.metroClock : Date.now(),
          carScale,
          scene.trip ? scene.tripMetro : scene.line,
        );
      }
      if (scene.selected) {
        const at = findPicked(scene.selected);
        if (at && scene.flyPending) {
          scene.flyPending = false;
          scene.following = false;
          scene.flyToken += 1;
          instance.flyTo(
            {
              center: [at[0], at[1]],
              zoom: Math.max(zoom, 15.5),
              pitch: 60,
              duration: 1200,
              padding: withInset(
                scene,
                instance,
                measuredPadding(instance, sidePadding(instance), true) ?? sidePadding(instance),
              ),
            },
            { followToken: scene.flyToken },
          );
        } else if (
          at &&
          scene.following &&
          (at[0] !== followCamera.center[0] || at[1] !== followCamera.center[1])
        ) {
          followCamera.center[0] = at[0];
          followCamera.center[1] = at[1];
          instance.jumpTo(followCamera);
        }
      }
      const trip = tripOf({
        origin: scene.origin,
        destination: scene.destination,
        trip: scene.trip,
        colors,
        colorVersion: scene.colorVersion,
        zoom,
      });
      const layers = trafficLayers({
        meshZoom: scene.lite ? LITE_MESH_ZOOM : undefined,
        colors,
        colorVersion: scene.colorVersion,
        dataVersion: scene.dataVersion,
        frame: scene.frame,
        zoom,
        line: scene.line,
        selected: scene.selected,
        layers: scene.layers,
        cells: scene.cells,
        busLines: scene.busLines,
        motion: scene.motion,
        metro: scene.metro,
        vehicleScale,
        carScale,
        carWidth,
        trip: scene.trip !== null,
        beneath: trip.beneath,
        above: trip.above,
      });
      if (scene.swarm && agents) {
        frame.timeMs = now;
        frame.zoom = zoom;
        frame.bearing = instance.getBearing();
        frame.pitch = instance.getPitch();
        frame.reducedMotion = scene.reduced;
        frame.colors = colors;
        layers.push(...swarmLayers(scene.swarm, frame, scene.agent));
      }
      deck.setProps({ layers });
      // Measured cost of building the layers, and the real frame interval, for the dev tools:
      // `document.querySelector(".traffic-map").dataset`.
      costSum += performance.now() - began;
      gapSum += lastTick ? now - lastTick : 0;
      lastTick = now;
      costFrames += 1;
      if (costFrames === 120) {
        const root = element.closest<HTMLElement>(".traffic-map");
        if (root) {
          root.dataset.frameCostMs = (costSum / costFrames).toFixed(2);
          root.dataset.frameIntervalMs = (gapSum / (costFrames - 1)).toFixed(1);
        }
        costSum = 0;
        gapSum = 0;
        costFrames = 0;
        lastTick = 0;
      }
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      lastTick = 0;
      if (!document.hidden) {
        scene.dirty = true;
        raf = requestAnimationFrame(tick);
      }
    };
    return {
      show() {
        restyle();
        theme.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["data-theme", "style"],
        });
        scheme.addEventListener("change", restyle);
        readMotion();
        motionQuery.addEventListener("change", readMotion);
        document.addEventListener("visibilitychange", onVisibility);
        onVisibility();
      },
      // Hidden, MapLibre stops drawing by itself; its ResizeObserver redraws at the right size
      // on the way back. The frame loop is ours to stop.
      hide() {
        cancelAnimationFrame(raf);
        lastTick = 0;
        document.removeEventListener("visibilitychange", onVisibility);
        motionQuery.removeEventListener("change", readMotion);
        theme.disconnect();
        scheme.removeEventListener("change", restyle);
      },
      dispose() {
        instance.remove();
        if (map.current === instance) map.current = null;
        if (overlay.current === deck) overlay.current = null;
        flown.current = undefined;
        focused.current = null;
      },
    };
  });

  // The lite form coming or going (the screen learns it is a phone only after hydration): the
  // frame loop reads it from the scene; the resolution and the buildings are set here.
  useEffect(() => {
    scene.lite = lite;
    scene.dirty = true;
    const instance = map.current;
    if (!instance || liteApplied.current === lite) return;
    liteApplied.current = lite;
    instance.setPixelRatio(lite ? litePixelRatio() : window.devicePixelRatio || 1);
    overlay.current?.setProps({ useDevicePixels: lite ? litePixelRatio() : true });
    if (scene.colors) instance.setStyle(buildMapStyle(scene.colors, lite));
  }, [scene, lite]);

  // A new reading, or another line picked: buses glide toward their new fixes.
  // A trip, too: only its lines' vehicles are kept.
  useEffect(() => {
    const only = trip ? new Set(trip.linhas) : line === null ? null : new Set([line]);
    scene.line = trip ? null : line;
    scene.trip = trip;
    scene.tripMetro = new Set(
      trip?.pernas.flatMap((perna) =>
        perna.modo === "metro" && perna.servico ? [perna.servico] : [],
      ),
    );
    scene.metroClock = Date.now();
    if (snapshot) {
      // Estimated trains are drawn from the timetable by the map itself (MetroFrame), and never
      // count as traffic: only GPS fixes glide and feed the columns.
      const live = snapshot.vehicles.filter(
        (vehicle) => !vehicle.estimated && (only === null || only.has(vehicle.line ?? "")),
      );
      scene.motion.update(live, performance.now(), scene.reduced ? 0 : GLIDE_MS);
      scene.cells = only ? [] : snapshot.cells.filter((cell) => cell.vehicles >= 2);
      scene.dataVersion += 1;
    }
    scene.dirty = true;
  }, [scene, snapshot, line, trip]);

  // The planned paths of the bus lines: static, fetched once per session. Without them the map
  // still works, so a failed fetch is left silent.
  useEffect(() => {
    let cancelled = false;
    loadBusLines().then(
      (lines) => {
        if (cancelled) return;
        scene.busLines = lines;
        scene.dirty = true;
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [scene]);

  useEffect(() => {
    scene.layers = drawnLayers(layers, trip);
    scene.swarm = swarm;
    scene.dirty = true;
  }, [scene, layers, swarm, trip]);

  useEffect(() => {
    scene.origin = origin;
    scene.destination = destination;
    scene.dirty = true;
  }, [scene, origin, destination]);

  useEffect(() => {
    scene.picking = picking;
    const canvas = map.current?.getCanvas();
    if (canvas) canvas.style.cursor = picking ? "crosshair" : "";
  }, [scene, picking]);

  // The trip's labels: where it ends, and where to get on and off each line. A transfer is one
  // pin, not two that overlap.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const pins: { at: [number, number]; label: string; quiet: boolean }[] = [];
    const rides = (trip?.pernas ?? []).flatMap((perna) =>
      perna.tipo === "onibus" && perna.tracado && perna.tracado.length >= 2
        ? [{ line: perna.servico ?? "", metro: perna.modo === "metro", path: perna.tracado }]
        : [],
    );
    rides.forEach((ride, index) => {
      // With a transfer each pin names its line: two "Embarque" would not say which bus. A metro
      // line is always named: "Linha 1" is how its stations sign it.
      const line = ride.metro
        ? ` · Linha ${ride.line.replace(/^L/, "")}`
        : rides.length > 1 && ride.line
          ? ` · ${ride.line}`
          : "";
      pins.push({ at: ride.path[0], label: `${index ? "Troca" : "Embarque"}${line}`, quiet: true });
      const next = rides[index + 1];
      const end = ride.path[ride.path.length - 1];
      if (!next || metersBetween(end, next.path[0]) > 250) {
        pins.push({ at: end, label: "Desça aqui", quiet: true });
      }
    });
    if (destination) {
      pins.push({ at: [destination.lng, destination.lat], label: destination.label, quiet: false });
    }
    const markers = pins.map((pin) => {
      const element = document.createElement("div");
      element.className = "map-pin";
      if (pin.quiet) element.dataset.tone = "quiet";
      element.textContent = pin.label;
      return new Marker({ element, anchor: "bottom", offset: [0, pin.quiet ? -14 : -10] })
        .setLngLat(pin.at)
        .addTo(instance);
    });
    return () => {
      for (const marker of markers) marker.remove();
    };
  }, [trip, destination]);

  // Pins. MapLibre skips camera animation under prefers-reduced-motion and jumps instead.
  useEffect(() => {
    const instance = map.current;
    if (!instance || !highlights?.length) return;
    const moved = flown.current !== highlights;
    flown.current = highlights;
    const markers = highlights.map((highlight) => {
      const element = document.createElement("div");
      element.className = "map-pin";
      element.textContent = highlight.label;
      return new Marker({ element, anchor: "bottom" })
        .setLngLat([highlight.lng, highlight.lat])
        .addTo(instance);
    });
    if (moved) {
      setSection(null);
      if (highlights.length === 1) {
        instance.flyTo({ center: [highlights[0].lng, highlights[0].lat], zoom: 15, pitch: 55 });
      } else {
        const bounds = new LngLatBounds();
        for (const highlight of highlights) bounds.extend([highlight.lng, highlight.lat]);
        instance.fitBounds(bounds, { padding: 120, maxZoom: 15, pitch: 45 });
      }
    }
    return () => {
      for (const marker of markers) marker.remove();
    };
  }, [highlights]);

  // The picked vehicle: fly to it on the next frame, then follow it (in the frame loop).
  const picked = useRef<string | null>(null);
  useEffect(() => {
    const was = picked.current;
    picked.current = selected;
    if (was === selected) return;
    scene.selected = selected;
    scene.following = false;
    scene.flyToken += 1;
    scene.flyPending = selected !== null;
    scene.dirty = true;
    if (selected) setSection(null);
    else if (was && map.current) {
      map.current.easeTo({ padding: withInset(scene, map.current, NO_PADDING), duration: 300 });
    }
  }, [scene, selected]);

  // The picked agent: its branch is lit in the frame loop. The camera fits the agent with its
  // superior and its subordinates once per pick, as soon as the swarm has it, unless a vehicle
  // owns the camera. A new reading for the same agent does not fly again, and a hand on the map
  // stops the flight (MapLibre's own). Under reduced motion MapLibre jumps instead.
  const aimed = useRef<string | null>(null);
  const fitted = useRef(false);
  useEffect(() => {
    scene.agent = selectedAgent;
    scene.dirty = true;
    const instance = map.current;
    if (selected || !selectedAgent) {
      // Nothing picked after an agent's fit: the padding goes back to the base, as for a vehicle.
      if (!selected && fitted.current && instance) {
        instance.easeTo({ padding: withInset(scene, instance, NO_PADDING), duration: 300 });
      }
      fitted.current = false;
      aimed.current = selectedAgent;
      return;
    }
    if (aimed.current === selectedAgent || !instance || !swarm) return;
    const bounds = agentBounds(swarm, selectedAgent);
    if (!bounds) return;
    aimed.current = selectedAgent;
    fitted.current = true;
    setSection(null);
    instance.fitBounds(bounds, {
      padding: withInset(scene, instance, agentPadding(instance)),
      // The padding stays on the map, so later moves keep the branch clear of the panels.
      absolutePadding: true,
      maxZoom: 15,
      pitch: 50,
      duration: FOCUS_MS,
    });
  }, [scene, selectedAgent, selected, swarm]);

  // The spotlight: pins while it is set, and one flight per problem id (a new reading of the same
  // problem is a new object and must not move the camera). A picked vehicle owns the camera, and a
  // picked agent's own effect owns the padding once the spotlight ends.
  const spotted = useRef<string | null>(null);
  useEffect(() => {
    const instance = map.current;
    if (!spotlight) {
      if (spotted.current && instance && !selected && !selectedAgent) {
        instance.easeTo({ padding: withInset(scene, instance, NO_PADDING), duration: 300 });
      }
      spotted.current = null;
      return;
    }
    if (!instance) return;
    const markers = spotlight.pins.map((pin) => {
      const element = document.createElement("div");
      element.className = "map-pin";
      element.dataset.tone = "critico";
      element.textContent = pin.label;
      return new Marker({ element, anchor: "bottom" })
        .setLngLat([pin.lng, pin.lat])
        .addTo(instance);
    });
    if (!selected && spotted.current !== spotlight.id) {
      const points: [number, number][] = spotlight.frame.length
        ? spotlight.frame
        : spotlight.pins.map((pin) => [pin.lng, pin.lat]);
      if (points.length) {
        const bounds = new LngLatBounds();
        for (const point of points) bounds.extend(point);
        spotted.current = spotlight.id;
        setSection(null);
        instance.fitBounds(bounds, {
          padding: withInset(scene, instance, agentPadding(instance)),
          absolutePadding: true,
          maxZoom: 15.5,
          pitch: 50,
          duration: FOCUS_MS,
        });
      }
    }
    return () => {
      for (const marker of markers) marker.remove();
    };
  }, [scene, spotlight, selected, selectedAgent]);

  // While nothing is picked, the spotlight's agent is the lit branch.
  const spotlightAgent = spotlight?.agent ?? null;
  useEffect(() => {
    scene.agent = selectedAgent ?? spotlightAgent;
    scene.dirty = true;
  }, [scene, selectedAgent, spotlightAgent]);

  // A side panel opened or closed at the right: the view eases to center in the room left. A
  // flight in progress lands first (it was aimed with the old room), then the view eases.
  useEffect(() => {
    scene.inset = insetRight;
    const instance = map.current;
    if (!instance) return;
    const shift = () => {
      if (scene.insetApplied === scene.inset) return;
      const now = instance.getPadding();
      const right = Math.max(0, (now.right ?? 0) + (scene.inset - scene.insetApplied) * rootRem());
      scene.insetApplied = scene.inset;
      const padding = { ...now, right };
      if (scene.following) {
        // The follow's jumps would cut the ease short: it pauses, and resumes when the ease lands.
        scene.following = false;
        scene.flyToken += 1;
        instance.easeTo({ padding, duration: INSET_MS }, { followToken: scene.flyToken });
      } else {
        instance.easeTo({ padding, duration: INSET_MS });
      }
    };
    if (instance.isMoving() && !scene.following) {
      instance.once("moveend", shift);
      return () => {
        instance.off("moveend", shift);
      };
    }
    shift();
  }, [scene, insetRight]);

  // A searched place. MapLibre jumps instead of flying under prefers-reduced-motion.
  useEffect(() => {
    const instance = map.current;
    if (!instance || !focus || focused.current === focus) return;
    focused.current = focus;
    setSection(null);
    const measured = measuredPadding(instance, focusPadding(instance));
    if (focus.kind === "point") {
      instance.flyTo({
        center: [focus.lng, focus.lat],
        zoom: focus.zoom ?? 15,
        pitch: focus.pitch ?? 55,
        ...(focus.bearing === undefined ? null : { bearing: focus.bearing }),
        duration: FOCUS_MS,
        // Off-center into the free area, without setting a padding that would outlive this move.
        offset: measured
          ? [(measured.left - measured.right) / 2, (measured.top - measured.bottom) / 2]
          : [0, 0],
      });
      return;
    }
    instance.fitBounds(
      [
        [focus.west, focus.south],
        [focus.east, focus.north],
      ],
      {
        padding: measured ?? focusPadding(instance),
        maxZoom: 15,
        pitch: 45,
        duration: FOCUS_MS,
      },
    );
  }, [focus]);

  const flyTo = (id: SectionId) => {
    setSection(id);
    const target = SECTIONS.find((item) => item.id === id);
    if (!target) return;
    map.current?.flyTo({
      center: [...target.center],
      zoom: target.zoom,
      pitch: target.pitch,
      bearing: target.bearing,
      duration: 1400,
    });
  };

  const offered = MAP_LAYERS.filter((id) => id !== "agentes" || offerAgents);
  const floating = chrome === "floating";

  const sections = (
    <SegmentedControl
      aria-label={floating ? "Trecho da cidade" : undefined}
      value={section}
      onValueChange={(next) => next !== null && flyTo(String(next) as SectionId)}
    >
      <SegmentedControlIndicator />
      {SECTIONS.map((item) => (
        <SegmentedControlItem key={item.id} value={item.id}>
          {item.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );

  const toggles = (
    <ToggleGroup
      multiple
      orientation={floating ? "vertical" : "horizontal"}
      aria-label={floating ? "Camadas do mapa" : undefined}
      aria-labelledby={floating ? undefined : layersLabel}
      className={floating ? "map-rail material" : undefined}
      value={layers.filter((id) => offered.includes(id))}
      onValueChange={(next) =>
        // Agents not offered keep their saved state for when the swarm arrives.
        setLayers([...(next as MapLayerId[]), ...layers.filter((id) => !offered.includes(id))])
      }
    >
      {offered.map((id) => {
        const Icon = LAYER_ICONS[id];
        return (
          <Tooltip key={id} delay={400}>
            <TooltipTrigger render={<Toggle value={id} data-layer={id} />}>
              <ToggleIcon className="map-layer-icon">
                <Icon />
              </ToggleIcon>
              <span className="map-layer-label">{LAYER_LABELS[id]}</span>
            </TooltipTrigger>
            <TooltipContent side={floating ? "left" : "top"} sideOffset={8}>
              {LAYER_HINTS[id]}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </ToggleGroup>
  );

  return (
    <div className="traffic-map" data-chrome={chrome} data-vehicle-open={selected ? "" : undefined}>
      <div className="traffic-map-canvas">
        <div ref={host} />
      </div>
      <div className="traffic-overlay">{children}</div>
      {cornerSlot && corner ? createPortal(corner, cornerSlot) : null}
      {floating ? (
        <>
          <div className="map-sections-bar">
            <div className="map-sections material">{sections}</div>
            {sectionsAddon}
          </div>
          {toggles}
        </>
      ) : (
        <div className="map-dock">
          <Field className="traffic-sections material">
            <FieldLabel>Trecho da cidade</FieldLabel>
            {sections}
          </Field>
          <div className="map-layers material">
            <span id={layersLabel} className="map-dock-label">
              Camadas
            </span>
            {toggles}
          </div>
        </div>
      )}
    </div>
  );
}

function metersBetween([lngA, latA]: [number, number], [lngB, latB]: [number, number]) {
  const lng = (lngB - lngA) * 111_320 * Math.cos((latA * Math.PI) / 180);
  return Math.hypot(lng, (latB - latA) * 111_320);
}
