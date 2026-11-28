"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
} from "maplibre-gl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { MapHighlight } from "@/lib/agent/events";
import type { Swarm } from "@/lib/swarm/types";
import { SECTIONS, type SectionId } from "@/lib/traffic/sections";
import { SMTR_ATTRIBUTION } from "@/lib/traffic/smtr-attribution";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import type { MapLayerId } from "./frame";
import { buildMapStyle, type MapColors, readMapColors } from "./map-style";
import { trafficLayers, trafficTooltip } from "./traffic-layers";

type Props = {
  snapshot: TrafficSnapshot | null;
  /** Show only this line's vehicles (and no congestion columns). */
  line?: string | null;
  /** Labeled pins; the camera moves to fit them whenever they change. */
  highlights?: MapHighlight[];
  initialSection?: SectionId;
  /** The agent tree to draw (components/map/swarm). Without it the "agentes" layer is not offered. */
  swarm?: Swarm | null;
  /** The layers that start switched on. Default: all of them. */
  defaultLayers?: readonly MapLayerId[];
  /** Panels drawn over the map. */
  children?: ReactNode;
};

export function TrafficMap({
  snapshot,
  line = null,
  highlights,
  initialSection = "centro",
  children,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const overlay = useRef<MapboxOverlay | null>(null);
  const [section, setSection] = useState<SectionId | null>(initialSection);
  const [colors, setColors] = useState<MapColors | null>(null);
  const start = useRef(initialSection);

  // The map: created once, restyled when the theme flips.
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    setWorkerUrl("/maplibre/maplibre-gl-worker.mjs"); // scripts/copy-map-worker.mjs
    const first = readMapColors(element);
    setColors(first);
    const view = SECTIONS.find((item) => item.id === start.current) ?? SECTIONS[0];
    const instance = new MapLibreMap({
      container: element,
      style: buildMapStyle(first),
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
      attributionControl: { customAttribution: SMTR_ATTRIBUTION, compact: true },
    });
    instance.addControl(new NavigationControl({ visualizePitch: true }), "bottom-right");
    const deck = new MapboxOverlay({ layers: [], getTooltip: trafficTooltip });
    instance.addControl(deck);
    map.current = instance;
    overlay.current = deck;

    const restyle = () => {
      const next = readMapColors(element);
      instance.setStyle(buildMapStyle(next));
      setColors(next);
    };
    const theme = new MutationObserver(restyle);
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "style"],
    });
    const scheme = matchMedia("(prefers-color-scheme: light)");
    scheme.addEventListener("change", restyle);

    return () => {
      theme.disconnect();
      scheme.removeEventListener("change", restyle);
      instance.remove();
      map.current = null;
      overlay.current = null;
    };
  }, []);

  useEffect(() => {
    if (snapshot && colors) {
      overlay.current?.setProps({ layers: trafficLayers(snapshot, colors, line) });
    }
  }, [snapshot, colors, line]);

  // Pins. MapLibre skips camera animation under prefers-reduced-motion and jumps instead.
  useEffect(() => {
    const instance = map.current;
    if (!instance || !highlights?.length) return;
    const markers = highlights.map((highlight) => {
      const element = document.createElement("div");
      element.className = "map-pin";
      element.textContent = highlight.label;
      return new Marker({ element, anchor: "bottom" })
        .setLngLat([highlight.lng, highlight.lat])
        .addTo(instance);
    });
    setSection(null);
    if (highlights.length === 1) {
      instance.flyTo({ center: [highlights[0].lng, highlights[0].lat], zoom: 15, pitch: 55 });
    } else {
      const bounds = new LngLatBounds();
      for (const highlight of highlights) bounds.extend([highlight.lng, highlight.lat]);
      instance.fitBounds(bounds, { padding: 120, maxZoom: 15, pitch: 45 });
    }
    return () => {
      for (const marker of markers) marker.remove();
    };
  }, [highlights]);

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

  return (
    <div className="traffic-map">
      <div className="traffic-map-canvas">
        <div ref={host} />
      </div>
      <div className="traffic-overlay">
        {children}
        <Field className="traffic-sections material">
          <FieldLabel>Trecho da cidade</FieldLabel>
          <SegmentedControl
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
        </Field>
      </div>
    </div>
  );
}
