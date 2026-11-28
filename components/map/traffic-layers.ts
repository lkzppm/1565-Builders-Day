import type { Layer, PickingInfo } from "@deck.gl/core";
import {
  ColumnLayer,
  IconLayer,
  PathLayer,
  ScatterplotLayer,
  SolidPolygonLayer,
  TextLayer,
} from "@deck.gl/layers";
import { SimpleMeshLayer } from "@deck.gl/mesh-layers";
import type { BusLinePath } from "@/lib/traffic/bus-lines";
import { METRO_LINES, type MetroLine } from "@/lib/traffic/metro";
import {
  type LngLat,
  REGION_BORDERS,
  REGION_SHAPES,
  type RegionShape,
} from "@/lib/traffic/regions";
import { speedBand, type TrafficCell, type Vehicle, type VehicleMode } from "@/lib/traffic/types";
import { bandWord } from "@/lib/traffic/vehicle-info";
import type { MapLayerId } from "./frame";
import type { MapColors } from "./map-style";
import { mapTip } from "./map-tip";
import type { CarNow, MetroFrame, TrainNow } from "./metro-frame";
import { toDeckMesh } from "./models/mesh-kit";
import { vehicleMesh } from "./models/vehicle-meshes";
import type { VehicleMotion } from "./vehicle-motion";

/** From this zoom in, vehicles are 3D models; further out they are dots, which read better. */
export const MESH_ZOOM = 13;

export type SceneInput = {
  colors: MapColors;
  /** Bumped whenever `colors` changes, so deck.gl recolors without re-reading every frame. */
  colorVersion: number;
  /** Bumped on every new reading. */
  dataVersion: number;
  /** Bumped on every frame drawn. */
  frame: number;
  zoom: number;
  line: string | null;
  /** From this zoom in vehicles are models instead of dots. Default: MESH_ZOOM. */
  meshZoom?: number;
  /** The vehicle picked: a ring on the ground under it. */
  selected: string | null;
  layers: ReadonlySet<MapLayerId>;
  cells: TrafficCell[];
  /** The planned paths of the bus and BRT lines; null until they load. */
  busLines: BusLinePath[] | null;
  motion: VehicleMotion;
  metro: MetroFrame;
  /** sizeScale of the bus and BRT models: at least a readable size on screen. */
  vehicleScale: number;
  /** sizeScale of the metro cars (MetroFrame was built with the same one). */
  carScale: number;
  /**
   * Extra widening of the metro cars on top of carScale: a 3 m wide car stretched to a readable
   * length is still a hairline at district zoom, lost on its own track.
   */
  carWidth: number;
  /**
   * A trip is drawn: the network, the stations and the picked line's full path step back, and only
   * the trip's own vehicles are handed in (`motion` and `metro` are filtered by the caller).
   */
  trip?: boolean;
  /** Layers drawn over the lines and under the vehicles (the trip). */
  beneath?: Layer[];
  /** Layers drawn over everything (the person's dot). */
  above?: Layer[];
};

// SimpleMeshLayer compares `mesh` by reference: one deck mesh per mode for the whole session.
const meshes = new Map<VehicleMode, ReturnType<typeof toDeckMesh>>();
function deckMesh(mode: VehicleMode) {
  let mesh = meshes.get(mode);
  if (!mesh) {
    mesh = toDeckMesh(vehicleMesh(mode));
    meshes.set(mode, mesh);
  }
  return mesh;
}

/** A station as the map draws it: one mark, however many lines stop there. */
type StationPoint = { name: string; lines: MetroLine[]; position: [number, number] };

// Lines 1 and 2 share the track from Central to Botafogo, and lines 1 and 4 meet at General
// Osório: the same station comes once per line in the data and is merged here by name.
const STATIONS: StationPoint[] = (() => {
  const byName = new Map<string, StationPoint>();
  for (const line of METRO_LINES) {
    for (const station of line.stations) {
      // A station is where the track passes it, so its mark sits on the drawn line.
      const { along, path } = line;
      let i = 1;
      while (i < along.length - 1 && along[i] < station.at) i++;
      const t = (station.at - along[i - 1]) / (along[i] - along[i - 1] || 1);
      const position: [number, number] = [
        path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t,
        path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t,
      ];
      const seen = byName.get(station.name);
      if (seen) seen.lines.push(line);
      else byName.set(station.name, { name: station.name, lines: [line], position });
    }
  }
  return [...byName.values()];
})();
const SINGLE_STATIONS = STATIONS.filter((station) => station.lines.length === 1);
const SHARED_STATIONS = STATIONS.filter((station) => station.lines.length > 1);

const pairKey = (station: StationPoint) => station.lines.map((line) => line.id).join("+");

// A shared station is a ring split down the middle, half in each line's color. deck.gl's circles
// take one color, so the split rings are painted on a canvas and drawn as icons. Repainted only
// when the theme changes the colors.
const ICON_PX = 64;
let stationIcons: {
  version: number;
  atlas: string;
  mapping: Record<string, { x: number; y: number; width: number; height: number }>;
} | null = null;
function sharedStationIcons(colors: MapColors, version: number) {
  if (stationIcons?.version === version) return stationIcons;
  const pairs = [
    ...new Map(SHARED_STATIONS.map((station) => [pairKey(station), station])).values(),
  ];
  const canvas = document.createElement("canvas");
  canvas.width = ICON_PX * pairs.length;
  canvas.height = ICON_PX;
  const context = canvas.getContext("2d");
  const mapping: Record<string, { x: number; y: number; width: number; height: number }> = {};
  const rgb = (color: readonly number[]) => `rgb(${color[0]} ${color[1]} ${color[2]})`;
  pairs.forEach((station, index) => {
    mapping[pairKey(station)] = { x: index * ICON_PX, y: 0, width: ICON_PX, height: ICON_PX };
    if (!context) return;
    const center = index * ICON_PX + ICON_PX / 2;
    const radius = ICON_PX * 0.36;
    context.fillStyle = rgb(colors.bg);
    context.beginPath();
    context.arc(center, ICON_PX / 2, radius, 0, Math.PI * 2);
    context.fill();
    context.lineWidth = ICON_PX * 0.17;
    // Left half in the first line's color, right half in the second's.
    const [first, second] = station.lines;
    context.strokeStyle = rgb(lineColor(colors, first));
    context.beginPath();
    context.arc(center, ICON_PX / 2, radius, Math.PI / 2, (Math.PI * 3) / 2);
    context.stroke();
    context.strokeStyle = rgb(lineColor(colors, second));
    context.beginPath();
    context.arc(center, ICON_PX / 2, radius, (Math.PI * 3) / 2, Math.PI / 2);
    context.stroke();
  });
  // deck.gl takes the atlas as an image URL.
  stationIcons = { version, atlas: canvas.toDataURL(), mapping };
  return stationIcons;
}

// Layers compare `data` by reference: the stations of one picked line are filtered once.
let pickedStations: { line: string; stations: StationPoint[] } | null = null;
function stationsOf(line: string) {
  if (pickedStations?.line !== line) {
    pickedStations = {
      line,
      stations: STATIONS.filter((station) => station.lines.some((item) => item.id === line)),
    };
  }
  return pickedStations.stations;
}

const lineColor = (colors: MapColors, line: MetroLine) => colors[line.id];

// Lit so a tint comes through close to its token: deck.gl's default material leaves the shaded
// side of a model near black, and a bus colored by its speed has to read at a glance.
const VEHICLE_MATERIAL = {
  ambient: 0.72,
  diffuse: 0.5,
  shininess: 10,
  specularColor: [36, 36, 36] as [number, number, number],
};

// PathLayer compares `data` by reference: the paths of one picked line are filtered once.
let picked: { from: BusLinePath[]; line: string; paths: BusLinePath[] } | null = null;
function pathsOf(all: BusLinePath[], line: string) {
  if (picked?.from !== all || picked.line !== line) {
    picked = { from: all, line, paths: all.filter((item) => item.line.line === line) };
  }
  return picked.paths;
}

const REGION_COLOR: Record<string, keyof MapColors> = {
  centro: "regionCentro",
  "zona-sul": "regionZonaSul",
  "zona-norte": "regionZonaNorte",
  "barra-jacarepagua": "regionBarra",
  "zona-oeste": "regionZonaOeste",
};
type RegionPiece = { region: RegionShape; ring: LngLat[] };
const REGION_PIECES: RegionPiece[] = REGION_SHAPES.flatMap((region) =>
  region.pieces.map((ring) => ({ region, ring })),
);

// The regions never move: their layers are built once per theme and handed to deck.gl as the same
// objects every frame, so it has nothing to diff.
// Close in, deck.gl's canvas lies over MapLibre's buildings, so the wash steps back to a trace.
let regionLayers: { version: number; near: boolean; layers: Layer[] } | null = null;
function regionsOf(colors: MapColors, version: number, near: boolean) {
  if (regionLayers?.version === version && regionLayers.near === near) return regionLayers.layers;
  const tint = (region: RegionShape) => colors[REGION_COLOR[region.id] ?? "regionZonaNorte"];
  regionLayers = {
    version,
    near,
    layers: [
      new SolidPolygonLayer<RegionPiece>({
        id: "regions-fill",
        data: REGION_PIECES,
        getPolygon: (piece) => piece.ring,
        getFillColor: (piece) => [...tint(piece.region), near ? 14 : 40],
      }),
      new PathLayer<LngLat[]>({
        id: "regions-borders",
        data: REGION_BORDERS,
        getPath: (border) => border,
        getColor: [...colors.fg, 70],
        getWidth: 1.25,
        widthUnits: "pixels",
        capRounded: true,
      }),
      new TextLayer<RegionShape>({
        id: "regions-labels",
        data: REGION_SHAPES,
        characterSet: "auto",
        fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
        fontWeight: 600,
        getText: (region) => region.name,
        getPosition: (region) => region.anchor,
        getSize: 13,
        sizeUnits: "pixels",
        getColor: [...colors.fg, 190],
        getTextAnchor: "middle",
        getAlignmentBaseline: "center",
        fontSettings: { sdf: true, buffer: 8 },
        // In SDF pixels at the atlas' 64 px font: a halo wide enough to cut the lines under it.
        outlineWidth: 5,
        outlineColor: [...colors.bg, 235],
        // Drawn at ground level like the wash under it: without this the pitched ground cuts
        // through the glyphs.
        parameters: { depthCompare: "always" },
      }),
    ],
  };
  return regionLayers.layers;
}

/**
 * Regions (off by default): the agents' operational split, a faint wash under everything else.
 * Columns: one per grid cell, as tall as the cell is busy and colored by how slowly it moves
 * (city zoom only: close in they would hide the vehicles). Bus and BRT lines: their planned paths
 * as a faint network, or the picked line alone, drawn strong. Buses and BRT: dots far out, models
 * close in, tinted by speed band, at their gliding positions. Metro: track, stations and the
 * estimated trains, in the line colors.
 */
export function trafficLayers(scene: SceneInput): Layer[] {
  const { colors, layers, line, motion, metro } = scene;
  const near = scene.zoom >= (scene.meshZoom ?? MESH_ZOOM);
  const out: Layer[] = [];
  const bandColor = (vehicle: Vehicle) => colors[speedBand(vehicle.speedKmh)];

  // The wash and its borders lie under everything; the names come later, over the lines, so no
  // line strikes through them. The regional agents stand at the same anchors with their region's
  // name: one label is enough.
  const regions = layers.has("regioes") ? regionsOf(colors, scene.colorVersion, near) : [];
  out.push(...regions.filter((layer) => layer.id !== "regions-labels"));
  const regionNames = layers.has("agentes")
    ? []
    : regions.filter((layer) => layer.id === "regions-labels");

  if (layers.has("lentidao") && !scene.trip) {
    out.push(
      new ColumnLayer<TrafficCell>({
        id: "cells",
        data: scene.cells,
        visible: !near && !line,
        getPosition: (cell) => [cell.lng, cell.lat],
        getElevation: (cell) => cell.vehicles,
        elevationScale: 30,
        radius: 70,
        diskResolution: 6,
        getFillColor: (cell) => [...colors[speedBand(cell.avgSpeedKmh)], 190],
        updateTriggers: { getFillColor: scene.colorVersion },
        material: false,
        pickable: true,
      }),
    );
  }

  // The picked line's own path is drawn whatever "trajetos" says: it is what was searched for.
  if (scene.busLines && !scene.trip && (line || layers.has("trajetos"))) {
    out.push(
      new PathLayer<BusLinePath>({
        id: "bus-lines",
        data: line ? pathsOf(scene.busLines, line) : scene.busLines,
        getPath: (item) => item.path,
        // The whole network stays faint under the vehicles; BRT corridors a step stronger. A
        // picked line is drawn alone and strong.
        getColor: (item) =>
          line
            ? [...colors.busLinePicked, 235]
            : item.line.mode === "brt"
              ? [...colors.brtLine, 150]
              : [...colors.busLine, near ? 110 : 70],
        getWidth: (item) => (line ? 5 : item.line.mode === "brt" ? 2.5 : 1.25),
        widthUnits: "pixels",
        capRounded: true,
        jointRounded: true,
        updateTriggers: {
          getColor: [scene.colorVersion, line, near],
          getWidth: line,
        },
        pickable: true,
      }),
    );
  }

  if (layers.has("metro") && !scene.trip) {
    const lines = line ? METRO_LINES.filter((item) => item.id === line) : METRO_LINES;
    out.push(
      new PathLayer<MetroLine>({
        id: "metro-lines",
        data: lines,
        getPath: (item) => item.path as [number, number][],
        // Thinner and fainter than the trains on it, so a train reads against its own line.
        getColor: (item) => [...lineColor(colors, item), 150],
        getWidth: 3,
        widthUnits: "pixels",
        capRounded: true,
        jointRounded: true,
        updateTriggers: { getColor: scene.colorVersion },
        pickable: true,
      }),
      new ScatterplotLayer<StationPoint>({
        id: "metro-stations",
        // With one line picked, every station on it is drawn in that line's color.
        data: line ? stationsOf(line) : SINGLE_STATIONS,
        getPosition: (item) => item.position,
        getFillColor: colors.bg,
        getLineColor: (item) =>
          lineColor(colors, item.lines.find((entry) => entry.id === line) ?? item.lines[0]),
        getRadius: 30,
        radiusMinPixels: 3.5,
        radiusMaxPixels: 8,
        stroked: true,
        lineWidthUnits: "pixels",
        getLineWidth: 2,
        updateTriggers: {
          getFillColor: scene.colorVersion,
          getLineColor: [scene.colorVersion, line],
        },
        pickable: true,
      }),
    );
    if (!line) {
      const icons = sharedStationIcons(colors, scene.colorVersion);
      out.push(
        new IconLayer<StationPoint>({
          id: "metro-stations-shared",
          data: SHARED_STATIONS,
          iconAtlas: icons.atlas,
          iconMapping: icons.mapping,
          getIcon: pairKey,
          getPosition: (item) => item.position,
          // A step larger than a one-line station: an interchange.
          getSize: 96,
          sizeUnits: "meters",
          sizeMinPixels: 13,
          sizeMaxPixels: 24,
          pickable: true,
        }),
      );
    }
  }

  out.push(...regionNames);
  if (scene.beneath) out.push(...scene.beneath);

  if (scene.selected) {
    const at =
      motion.position(scene.selected) ??
      (layers.has("metro") ? metro.position(scene.selected) : undefined);
    if (at) {
      HALO[0].position[0] = at[0];
      HALO[0].position[1] = at[1];
      out.push(
        new ScatterplotLayer<HaloPoint>({
          id: "selected-halo",
          data: HALO,
          getPosition: (item) => item.position,
          getFillColor: [...colors.accent, 56],
          getLineColor: [...colors.accent, 240],
          stroked: true,
          lineWidthUnits: "pixels",
          getLineWidth: 2.5,
          getRadius: 26,
          radiusMinPixels: 15,
          radiusMaxPixels: 44,
          updateTriggers: {
            getPosition: scene.frame,
            getFillColor: scene.colorVersion,
            getLineColor: scene.colorVersion,
          },
        }),
      );
    }
  }

  const showBus = layers.has("onibus");
  const showBrt = layers.has("brt");
  if (showBus || showBrt) {
    const position =
      (start: number) =>
      (_: Vehicle, { index, target }: { index: number; target: number[] }) => {
        const i = (start + index) * 2;
        target[0] = motion.current[i];
        target[1] = motion.current[i + 1];
        target[2] = 0;
        return target as [number, number, number];
      };
    if (near) {
      for (const group of motion.groups) {
        if (!(group.mode === "brt" ? showBrt : showBus)) continue;
        out.push(
          new SimpleMeshLayer<Vehicle>({
            id: `vehicles-${group.mode}`,
            data: group.data,
            mesh: deckMesh(group.mode),
            sizeScale: scene.vehicleScale,
            getPosition: position(group.start),
            getOrientation: (_, { index }) => [0, motion.yaw[group.start + index], 0],
            getColor: bandColor,
            material: VEHICLE_MATERIAL,
            updateTriggers: {
              getPosition: scene.frame,
              getOrientation: scene.dataVersion,
              getColor: scene.colorVersion,
            },
            pickable: true,
          }),
        );
      }
    } else {
      for (const group of motion.groups) {
        const brt = group.mode === "brt";
        if (!(brt ? showBrt : showBus)) continue;
        out.push(
          new ScatterplotLayer<Vehicle>({
            id: `vehicles-${group.mode}-dots`,
            data: group.data,
            getPosition: position(group.start),
            getFillColor: bandColor,
            getLineColor: colors.brt,
            getLineWidth: brt ? 12 : 0,
            stroked: brt,
            lineWidthMaxPixels: 2,
            getRadius: 22,
            radiusMinPixels: line || scene.trip ? 6 : 3,
            radiusMaxPixels: 9,
            updateTriggers: {
              getPosition: scene.frame,
              getFillColor: scene.colorVersion,
              getLineColor: scene.colorVersion,
            },
            pickable: true,
          }),
        );
      }
    }
  }

  if (layers.has("metro")) {
    if (near) {
      out.push(
        new SimpleMeshLayer<CarNow>({
          id: "metro-cars",
          data: metro.cars,
          mesh: deckMesh("metro"),
          sizeScale: scene.carScale,
          getScale: [scene.carWidth, 1, scene.carWidth],
          getPosition: (car) => car.position,
          getOrientation: (car) => car.orientation,
          getColor: (car) => lineColor(colors, car.train.line),
          material: VEHICLE_MATERIAL,
          pickable: true,
        }),
      );
    } else {
      out.push(
        new ScatterplotLayer<TrainNow>({
          id: "metro-trains",
          data: metro.trains,
          getPosition: (train) => train.position,
          getFillColor: (train) => lineColor(colors, train.line),
          getLineColor: colors.bg,
          stroked: true,
          lineWidthUnits: "pixels",
          getLineWidth: 1.5,
          getRadius: 60,
          radiusMinPixels: 4,
          radiusMaxPixels: 10,
          pickable: true,
        }),
      );
    }
  }
  if (scene.above) out.push(...scene.above);
  return out;
}

type HaloPoint = { position: [number, number] };
// One reused point: the ring moves every frame without allocating.
const HALO: HaloPoint[] = [{ position: [0, 0] }];

/** The vehicle id behind a picked object: a bus, a BRT, or the train a metro car belongs to. */
export function pickedVehicleId({ layer, object }: PickingInfo): string | null {
  if (!layer || !object) return null;
  if (layer.id === "metro-cars") return (object as CarNow).train.id;
  if (layer.id === "metro-trains") return (object as TrainNow).id;
  if (layer.id.startsWith("vehicles")) return (object as Vehicle).id;
  return null;
}

const kmh = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Shown wherever an estimated train is: the event rules forbid passing an estimate as live. */
export const METRO_ESTIMATE = "posição estimada pela grade horária, não é GPS";

const terminal = (line: MetroLine, direction: 0 | 1) => {
  const station = direction === 0 ? line.stations[line.stations.length - 1] : line.stations[0];
  return station.name.split(" / ")[0];
};

// The colors the map itself draws with, so a card's badge matches what the pointer is on.
const MODE_TINT = { onibus: "var(--bus-line)", brt: "var(--brt-line)" } as const;
const metroTint = (line: MetroLine) => `var(--metro-${line.id.slice(1)})`;
// "Linha 1": the kicker already says it is the metro, and the terminals go on their own row.
const metroTitle = (line: MetroLine) => `Linha ${line.id.slice(1)}`;
const bandDot = (speedKmh: number) => `var(--band-${speedKmh < 1 ? "slow" : speedBand(speedKmh)})`;

/** The card for whatever the pointer rests on (map-tip.ts), or null. */
export function trafficTooltip({ layer, object }: PickingInfo) {
  if (!object || !layer) return null;
  switch (layer.id) {
    case "cells": {
      const cell = object as TrafficCell;
      return mapTip({
        icon: "lentidao",
        tint: bandDot(cell.avgSpeedKmh),
        kicker: "Lentidão",
        title: `${cell.vehicles} veículos nesta quadra`,
        facts: [
          {
            text: `média ${kmh.format(cell.avgSpeedKmh)} km/h`,
            dot: bandDot(cell.avgSpeedKmh),
          },
        ],
        note: "GPS de ônibus e BRT, quadras de 400 m",
      });
    }
    case "bus-lines": {
      const { line } = object as BusLinePath;
      return mapTip({
        icon: "trajeto",
        tint: MODE_TINT[line.mode],
        kicker: line.mode === "brt" ? "Linha de BRT" : "Linha de ônibus",
        title: line.line,
        subtitle: line.name,
        note: "trajeto planejado",
      });
    }
    case "metro-lines": {
      const line = object as MetroLine;
      return mapTip({
        icon: "metro",
        tint: metroTint(line),
        kicker: "Metrô",
        title: metroTitle(line),
        subtitle: `${terminal(line, 1)} ↔ ${terminal(line, 0)}`,
      });
    }
    case "metro-stations":
    case "metro-stations-shared": {
      const station = object as StationPoint;
      const numbers = station.lines.map((line) => line.id.slice(1));
      const lines =
        numbers.length > 1
          ? `Linhas ${numbers.slice(0, -1).join(", ")} e ${numbers.at(-1)}`
          : `Linha ${numbers[0]}`;
      return mapTip({
        icon: "metro",
        tint: metroTint(station.lines[0]),
        kicker: "Estação de metrô",
        title: station.name,
        subtitle: lines,
      });
    }
    case "metro-cars":
    case "metro-trains": {
      const train = layer.id === "metro-cars" ? (object as CarNow).train : (object as TrainNow);
      return mapTip({
        icon: "metro",
        tint: metroTint(train.line),
        kicker: "Metrô",
        title: metroTitle(train.line),
        subtitle: `sentido ${terminal(train.line, train.direction)}`,
        note: METRO_ESTIMATE,
      });
    }
  }
  const vehicle = object as Vehicle;
  const mode = vehicle.mode === "brt" ? "brt" : "onibus";
  return mapTip({
    icon: mode,
    tint: MODE_TINT[mode],
    kicker: mode === "brt" ? "BRT" : "Ônibus",
    title: vehicle.line ?? `Veículo ${vehicle.id}`,
    subtitle: vehicle.lineName,
    facts: [
      {
        text: `${kmh.format(vehicle.speedKmh)} km/h · ${bandWord(vehicle.speedKmh)}`,
        dot: bandDot(vehicle.speedKmh),
      },
    ],
    note: vehicle.line ? `Veículo ${vehicle.id} · GPS` : "sem linha informada · GPS",
  });
}
