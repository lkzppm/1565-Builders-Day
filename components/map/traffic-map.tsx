"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Map as MapLibreMap, NavigationControl, setWorkerUrl } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { SECTIONS, type SectionId } from "@/lib/traffic/sections";
import { SMTR_ATTRIBUTION } from "@/lib/traffic/smtr";
import { FREE_KMH, SLOW_KMH, type TrafficSnapshot } from "@/lib/traffic/types";
import { buildMapStyle, type MapColors, readMapColors } from "./map-style";
import { trafficLayers, trafficTooltip } from "./traffic-layers";

const POLL_MS = 20_000;
const time = new Intl.DateTimeFormat("pt-BR", { timeStyle: "medium" });
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

type Status = { state: "loading" } | { state: "live" } | { state: "error"; message: string };

export function TrafficMap() {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const [section, setSection] = useState<SectionId>("centro");
  const [snapshot, setSnapshot] = useState<TrafficSnapshot | null>(null);
  const [status, setStatus] = useState<Status>({ state: "loading" });
  // Latest values for the map callbacks, which outlive a render.
  const latest = useRef<{ snapshot: TrafficSnapshot | null; colors: MapColors | null }>({
    snapshot: null,
    colors: null,
  });
  const overlay = useRef<MapboxOverlay | null>(null);

  // The map: created once, restyled when the theme flips.
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    setWorkerUrl("/maplibre/maplibre-gl-worker.mjs"); // scripts/copy-map-worker.mjs
    const colors = readMapColors(element);
    latest.current.colors = colors;
    const start = SECTIONS.find((item) => item.id === "centro") ?? SECTIONS[0];
    const instance = new MapLibreMap({
      container: element,
      style: buildMapStyle(colors),
      center: [...start.center],
      zoom: start.zoom,
      pitch: start.pitch,
      bearing: start.bearing,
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
      latest.current.colors = next;
      instance.setStyle(buildMapStyle(next));
      if (latest.current.snapshot) {
        deck.setProps({ layers: trafficLayers(latest.current.snapshot, next) });
      }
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

  // The feed: poll while the tab is visible.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/traffic");
        const body = await response.json();
        if (!response.ok) throw new Error(body.error ?? `HTTP ${response.status}`);
        if (cancelled) return;
        setSnapshot(body as TrafficSnapshot);
        setStatus({ state: "live" });
      } catch (error) {
        if (cancelled) return;
        setStatus({ state: "error", message: error instanceof Error ? error.message : "erro" });
      }
    };
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);

  useEffect(() => {
    latest.current.snapshot = snapshot;
    const colors = latest.current.colors;
    if (snapshot && colors) overlay.current?.setProps({ layers: trafficLayers(snapshot, colors) });
  }, [snapshot]);

  const flyTo = (id: SectionId) => {
    setSection(id);
    const target = SECTIONS.find((item) => item.id === id);
    if (!target) return;
    // MapLibre skips the flight under prefers-reduced-motion (essential is false) and jumps.
    map.current?.flyTo({
      center: [...target.center],
      zoom: target.zoom,
      pitch: target.pitch,
      bearing: target.bearing,
      duration: 1400,
    });
  };

  const vehicles = snapshot?.vehicles ?? [];
  const average = vehicles.length
    ? vehicles.reduce((sum, vehicle) => sum + vehicle.speedKmh, 0) / vehicles.length
    : null;
  const slow = vehicles.filter((vehicle) => vehicle.speedKmh < SLOW_KMH).length;

  return (
    <div className="traffic-map">
      <div className="traffic-map-canvas">
        <div ref={host} />
      </div>
      <section className="traffic-panel material" aria-label="Trânsito agora">
        <Field>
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
        <dl className="traffic-stats">
          <div>
            <dt>Veículos</dt>
            <dd>{snapshot ? number.format(vehicles.length) : "…"}</dd>
          </div>
          <div>
            <dt>Velocidade média</dt>
            <dd>{average === null ? "…" : `${number.format(average)} km/h`}</dd>
          </div>
          <div>
            <dt>Abaixo de {SLOW_KMH} km/h</dt>
            <dd>{snapshot ? number.format(slow) : "…"}</dd>
          </div>
        </dl>
        <ul className="traffic-legend" aria-label="Legenda de velocidade">
          <li data-band="slow">até {SLOW_KMH} km/h</li>
          <li data-band="medium">
            {SLOW_KMH} a {FREE_KMH} km/h
          </li>
          <li data-band="free">acima de {FREE_KMH} km/h</li>
        </ul>
        <p className="traffic-status" role="status">
          {status.state === "error" ? (
            <span className="text-danger">Sem dados da SMTR agora ({status.message}).</span>
          ) : snapshot ? (
            <>
              <span className="live-dot" aria-hidden="true" /> GPS de ônibus e BRT, atualizado às{" "}
              {time.format(snapshot.fetchedAt * 1000)}
            </>
          ) : (
            "Carregando posições…"
          )}
        </p>
      </section>
    </div>
  );
}
