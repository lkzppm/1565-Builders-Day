import type { Layer, PickingInfo } from "@deck.gl/core";
import { ColumnLayer, PathLayer, ScatterplotLayer } from "@deck.gl/layers";
import { SimpleMeshLayer } from "@deck.gl/mesh-layers";
import { METRO_LINES, type MetroLine, type MetroStation } from "@/lib/traffic/metro";
import { speedBand, type TrafficCell, type Vehicle, type VehicleMode } from "@/lib/traffic/types";
import type { MapLayerId } from "./frame";
import type { MapColors } from "./map-style";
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
  layers: ReadonlySet<MapLayerId>;
  cells: TrafficCell[];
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

type StationPoint = MetroStation & { line: MetroLine; position: [number, number] };
const STATIONS: StationPoint[] = METRO_LINES.flatMap((line) =>
  line.stations.map((station) => {
    const point = [0, 0, 0];
    // A station is where the track passes it, so its dot sits on the drawn line.
    const { along, path } = line;
    let i = 1;
    while (i < along.length - 1 && along[i] < station.at) i++;
    const t = (station.at - along[i - 1]) / (along[i] - along[i - 1] || 1);
    point[0] = path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t;
    point[1] = path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t;
    return { ...station, line, position: [point[0], point[1]] as [number, number] };
  }),
);

const lineColor = (colors: MapColors, line: MetroLine) => colors[line.id];

/**
 * Columns: one per grid cell, as tall as the cell is busy and colored by how slowly it moves
 * (city zoom only: close in they would hide the vehicles). Buses and BRT: dots far out, models
 * close in, tinted by speed band, at their gliding positions. Metro: track, stations and the
 * estimated trains, in the line colors.
 */
export function trafficLayers(scene: SceneInput): Layer[] {
  const { colors, layers, line, motion, metro } = scene;
  const near = scene.zoom >= MESH_ZOOM;
  const out: Layer[] = [];
  const bandColor = (vehicle: Vehicle) => colors[speedBand(vehicle.speedKmh)];

  if (layers.has("onibus")) {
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

  if (layers.has("metro")) {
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
        data: line ? STATIONS.filter((item) => item.line.id === line) : STATIONS,
        getPosition: (item) => item.position,
        getFillColor: colors.bg,
        getLineColor: (item) => lineColor(colors, item.line),
        getRadius: 30,
        radiusMinPixels: 3.5,
        radiusMaxPixels: 8,
        stroked: true,
        lineWidthUnits: "pixels",
        getLineWidth: 2,
        updateTriggers: { getFillColor: scene.colorVersion, getLineColor: scene.colorVersion },
        pickable: true,
      }),
    );
  }

  if (layers.has("onibus")) {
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
        out.push(
          new SimpleMeshLayer<Vehicle>({
            id: `vehicles-${group.mode}`,
            data: group.data,
            mesh: deckMesh(group.mode),
            sizeScale: scene.vehicleScale,
            getPosition: position(group.start),
            getOrientation: (_, { index }) => [0, motion.yaw[group.start + index], 0],
            getColor: bandColor,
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
      out.push(
        new ScatterplotLayer<Vehicle>({
          id: "vehicles",
          data: motion.vehicles,
          getPosition: position(0),
          getFillColor: bandColor,
          getLineColor: colors.brt,
          getLineWidth: (vehicle) => (vehicle.mode === "brt" ? 12 : 0),
          stroked: true,
          lineWidthMaxPixels: 2,
          getRadius: 22,
          radiusMinPixels: line ? 6 : 2.5,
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
  return out;
}

// deck.gl styles its tooltip inline, so the tokens go in as inline styles too.
export const TOOLTIP_STYLE = {
  padding: "0.375rem 0.625rem",
  borderRadius: "0.5rem",
  background: "var(--bg-raised)",
  boxShadow: "var(--shadow-pop)",
  color: "var(--fg)",
  fontSize: "0.8125rem",
  maxWidth: "22rem",
};

const kmh = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** Shown wherever an estimated train is: the event rules forbid passing an estimate as live. */
export const METRO_ESTIMATE = "posição estimada pela grade horária, não é GPS";

const terminal = (line: MetroLine, direction: 0 | 1) => {
  const station = direction === 0 ? line.stations[line.stations.length - 1] : line.stations[0];
  return station.name.split(" / ")[0];
};

export function trafficTooltip({ layer, object }: PickingInfo) {
  if (!object || !layer) return null;
  const say = (text: string) => ({ style: TOOLTIP_STYLE, text });
  switch (layer.id) {
    case "cells": {
      const cell = object as TrafficCell;
      return say(`${cell.vehicles} veículos · média ${kmh.format(cell.avgSpeedKmh)} km/h`);
    }
    case "metro-lines":
      return say(`${(object as MetroLine).name}`);
    case "metro-stations": {
      const station = object as StationPoint;
      return say(`Estação ${station.name} · ${station.line.name.split(" · ")[0]}`);
    }
    case "metro-cars":
    case "metro-trains": {
      const train = layer.id === "metro-cars" ? (object as CarNow).train : (object as TrainNow);
      return say(
        `${train.line.name} · sentido ${terminal(train.line, train.direction)} · ${METRO_ESTIMATE}`,
      );
    }
  }
  const vehicle = object as Vehicle;
  const kind = vehicle.mode === "brt" ? "BRT" : "Ônibus";
  const line = vehicle.line ? `${kind} ${vehicle.line}` : `${kind} ${vehicle.id}`;
  return say(
    `${line}${vehicle.lineName ? ` · ${vehicle.lineName}` : ""} · ${kmh.format(vehicle.speedKmh)} km/h`,
  );
}
