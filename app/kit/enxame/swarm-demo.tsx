"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { PickingInfo } from "@deck.gl/core";
import { ScatterplotLayer } from "@deck.gl/layers";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { Map as MapLibreMap, NavigationControl, setWorkerUrl } from "maplibre-gl";
import { useEffect, useRef } from "react";
import type { MapFrame } from "@/components/map/frame";
import { buildMapStyle, type MapColors, readMapColors } from "@/components/map/map-style";
import { swarmLayers, swarmTooltip } from "@/components/map/swarm/swarm-layers";
import { SwarmPanel } from "@/components/map/swarm/swarm-panel";
import { useSwarm } from "@/components/map/swarm/use-swarm";
import { useTraffic } from "@/components/map/use-traffic";
import type { Swarm } from "@/lib/swarm/types";
import { speedBand, type TrafficSnapshot, type Vehicle } from "@/lib/traffic/types";

type View = { center: [number, number]; zoom: number; pitch: number; bearing: number };

/** The whole city, tilted, unless the query string asks for another camera. */
function initialView(): View {
  const params = new URLSearchParams(window.location.search);
  const read = (key: string, fallback: number) => {
    const value = Number(params.get(key));
    return params.has(key) && Number.isFinite(value) ? value : fallback;
  };
  return {
    center: [read("lng", -43.34), read("lat", -22.93)],
    zoom: read("z", 10.6),
    pitch: read("pitch", 55),
    bearing: read("bearing", -12),
  };
}

const TOOLTIP_STYLE = {
  padding: "0.375rem 0.625rem",
  borderRadius: "0.5rem",
  background: "var(--bg-raised)",
  boxShadow: "var(--shadow-pop)",
  color: "var(--fg)",
  fontSize: "0.8125rem",
};

function tooltip(info: PickingInfo) {
  const swarm = swarmTooltip(info);
  if (swarm) return swarm;
  if (info.layer?.id !== "demo-vehicles" || !info.object) return null;
  const vehicle = info.object as Vehicle;
  return {
    style: TOOLTIP_STYLE,
    text: `${vehicle.mode === "brt" ? "BRT" : "Ônibus"} ${vehicle.line ?? vehicle.id} · ${Math.round(vehicle.speedKmh)} km/h`,
  };
}

export function SwarmDemo() {
  const { snapshot, status } = useTraffic();
  const swarm = useSwarm(snapshot);
  const host = useRef<HTMLElement>(null);
  // The animation loop reads the latest reading and tree from refs, so it never restarts.
  const live = useRef<{ snapshot: TrafficSnapshot | null; swarm: Swarm | null }>({
    snapshot: null,
    swarm: null,
  });
  live.current = { snapshot, swarm };

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
    let colors: MapColors = readMapColors(element);
    const view = initialView();
    const map = new MapLibreMap({
      container: element,
      style: buildMapStyle(colors),
      ...view,
      maxPitch: 75,
      attributionControl: { compact: true },
    });
    map.addControl(new NavigationControl({ visualizePitch: true }), "bottom-right");
    const overlay = new MapboxOverlay({ layers: [], getTooltip: tooltip });
    map.addControl(overlay);

    const restyle = () => {
      colors = readMapColors(element);
      map.setStyle(buildMapStyle(colors));
    };
    const theme = new MutationObserver(restyle);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "style"],
    });
    const scheme = matchMedia("(prefers-color-scheme: light)");
    scheme.addEventListener("change", restyle);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");

    let byId = new Map<string, Vehicle>();
    let indexed: TrafficSnapshot | null = null;
    let frameId = 0;
    const draw = () => {
      frameId = requestAnimationFrame(draw);
      const { snapshot: reading, swarm: tree } = live.current;
      if (!reading) return;
      if (reading !== indexed) {
        byId = new Map(reading.vehicles.map((vehicle) => [vehicle.id, vehicle]));
        indexed = reading;
      }
      const frame: MapFrame = {
        timeMs: performance.now(),
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
        reducedMotion: motion.matches,
        colors,
        vehiclePosition: (id) => {
          const vehicle = byId.get(id);
          return vehicle ? [vehicle.lng, vehicle.lat] : undefined;
        },
      };
      overlay.setProps({
        layers: [
          new ScatterplotLayer<Vehicle>({
            id: "demo-vehicles",
            data: reading.vehicles,
            getPosition: (vehicle) => [vehicle.lng, vehicle.lat],
            getFillColor: (vehicle) => [...colors[speedBand(vehicle.speedKmh)], 200],
            getRadius: 18,
            radiusMinPixels: 1.5,
            radiusMaxPixels: 6,
            pickable: true,
            updateTriggers: { getFillColor: colors },
          }),
          ...(tree ? swarmLayers(tree, frame) : []),
        ],
      });
    };
    frameId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frameId);
      theme.disconnect();
      scheme.removeEventListener("change", restyle);
      map.remove();
    };
  }, []);

  return (
    <div className="swarm-demo">
      <div className="swarm-demo-map">
        <section ref={host} aria-label="Mapa 3D com o enxame de agentes" />
      </div>
      <aside className="swarm-demo-aside" aria-label="Painel do enxame">
        {status.state === "error" ? (
          <p className="swarm-note">Sem leitura do GPS agora: {status.message}</p>
        ) : null}
        <SwarmPanel swarm={swarm} />
      </aside>
    </div>
  );
}
