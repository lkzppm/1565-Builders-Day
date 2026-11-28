import type { Layer, PickingInfo } from "@deck.gl/core";
import { ColumnLayer, ScatterplotLayer } from "@deck.gl/layers";
import {
  speedBand,
  type TrafficCell,
  type TrafficSnapshot,
  type Vehicle,
} from "@/lib/traffic/types";
import type { MapColors } from "./map-style";

// Columns: one per grid cell, as tall as the cell is busy and colored by how slowly it moves.
// Dots: every vehicle, colored by its own speed; BRT gets an accent ring.
export function trafficLayers(
  snapshot: TrafficSnapshot,
  colors: MapColors,
  line: string | null = null,
): Layer[] {
  // One line picked: its vehicles only, drawn larger, and no city-wide columns to hide them.
  const vehicles = line
    ? snapshot.vehicles.filter((vehicle) => vehicle.line === line)
    : snapshot.vehicles;
  return [
    new ColumnLayer<TrafficCell>({
      id: "cells",
      data: line ? [] : snapshot.cells.filter((cell) => cell.vehicles >= 2),
      getPosition: (cell) => [cell.lng, cell.lat],
      getElevation: (cell) => cell.vehicles,
      elevationScale: 30,
      radius: 70,
      diskResolution: 6,
      getFillColor: (cell) => [...colors[speedBand(cell.avgSpeedKmh)], 190],
      material: false,
      pickable: true,
    }),
    new ScatterplotLayer<Vehicle>({
      id: "vehicles",
      data: vehicles,
      getPosition: (vehicle) => [vehicle.lng, vehicle.lat],
      getFillColor: (vehicle) => colors[speedBand(vehicle.speedKmh)],
      getLineColor: colors.brt,
      getLineWidth: (vehicle) => (vehicle.mode === "brt" ? 12 : 0),
      stroked: true,
      lineWidthMaxPixels: 2,
      getRadius: 22,
      radiusMinPixels: line ? 6 : 2.5,
      radiusMaxPixels: 9,
      pickable: true,
    }),
  ];
}

// deck.gl styles its tooltip inline, so the tokens go in as inline styles too.
const TOOLTIP_STYLE = {
  padding: "0.375rem 0.625rem",
  borderRadius: "0.5rem",
  background: "var(--bg-raised)",
  boxShadow: "var(--shadow-pop)",
  color: "var(--fg)",
  fontSize: "0.8125rem",
};

const kmh = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

export function trafficTooltip({ layer, object }: PickingInfo) {
  if (!object || !layer) return null;
  if (layer.id === "cells") {
    const cell = object as TrafficCell;
    return {
      style: TOOLTIP_STYLE,
      text: `${cell.vehicles} veículos · média ${kmh.format(cell.avgSpeedKmh)} km/h`,
    };
  }
  const vehicle = object as Vehicle;
  const kind = vehicle.mode === "brt" ? "BRT" : "Ônibus";
  const line = vehicle.line ? `${kind} ${vehicle.line}` : `${kind} ${vehicle.id}`;
  return {
    style: TOOLTIP_STYLE,
    text: `${line}${vehicle.lineName ? ` · ${vehicle.lineName}` : ""} · ${kmh.format(vehicle.speedKmh)} km/h`,
  };
}
