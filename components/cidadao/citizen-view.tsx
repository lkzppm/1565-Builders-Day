"use client";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from "@ui-sdk/react/combobox";
import { useMemo, useState } from "react";
import { TrafficMap } from "@/components/map/traffic-map";
import { LiveStatus, SpeedLegend } from "@/components/map/traffic-stats";
import { useTraffic } from "@/components/map/use-traffic";
import { Button } from "@/components/ui/button";
import { SiteAbout } from "@/components/ui/site-footer";
import type { MapHighlight } from "@/lib/agent/events";
import { nearestPlace } from "@/lib/traffic/places";
import type { VehicleMode } from "@/lib/traffic/types";

const MODE_NAME: Record<VehicleMode, string | null> = { onibus: null, brt: "BRT", metro: "Metrô" };

const kmh = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** For someone at a bus stop: pick a line, see where its vehicles are right now. */
export function CitizenView() {
  const { snapshot, status } = useTraffic();
  const [line, setLine] = useState<string | null>(null);
  // The vehicle being followed: its pin is re-derived from every new reading, so it moves with it.
  const [followed, setFollowed] = useState<string | null>(null);

  const lines = useMemo(() => {
    const seen = new Map<string, { name: string; mode: VehicleMode; count: number }>();
    for (const vehicle of snapshot?.vehicles ?? []) {
      if (!vehicle.line) continue;
      const entry = seen.get(vehicle.line) ?? {
        name: vehicle.lineName ?? "",
        mode: vehicle.mode,
        count: 0,
      };
      entry.count += 1;
      seen.set(vehicle.line, entry);
    }
    return [...seen.entries()]
      .map(([value, entry]) => ({ value, ...entry }))
      .sort((a, b) => a.value.localeCompare(b.value, "pt-BR", { numeric: true }));
  }, [snapshot]);

  const vehicles = useMemo(
    () =>
      (snapshot?.vehicles ?? [])
        .filter((vehicle) => line !== null && vehicle.line === line)
        .map((vehicle) => ({ ...vehicle, place: nearestPlace(vehicle.lng, vehicle.lat).name }))
        // The feed's order changes between readings; the list should not jump around.
        .sort((a, b) => a.id.localeCompare(b.id)),
    [snapshot, line],
  );
  const highlights = useMemo<MapHighlight[]>(() => {
    const vehicle = vehicles.find((item) => item.id === followed);
    return vehicle
      ? [{ lng: vehicle.lng, lat: vehicle.lat, label: `${line} · ${vehicle.id}` }]
      : [];
  }, [vehicles, followed, line]);
  const picked = lines.find((item) => item.value === line);

  return (
    <TrafficMap
      snapshot={snapshot}
      line={line}
      highlights={highlights}
      defaultLayers={["onibus", "metro"]}
    >
      <section className="traffic-panel material citizen-panel" aria-labelledby="citizen-title">
        <h2 id="citizen-title" className="citizen-title">
          Buscar linha ou rota
        </h2>
        <Combobox
          value={line}
          onValueChange={(next) => {
            setLine(typeof next === "string" ? next : null);
            setFollowed(null);
          }}
        >
          <div data-slot="stack">
            <ComboboxLabel>Qual linha você espera?</ComboboxLabel>
            <ComboboxInput placeholder="Número ou destino, ex.: 474 ou Copacabana" />
          </div>
          <ComboboxContent>
            <ComboboxEmpty>Nenhuma linha em operação com esse nome.</ComboboxEmpty>
            <ComboboxList>
              {lines.map((item) => (
                <ComboboxItem
                  key={item.value}
                  value={item.value}
                  label={`${item.value} · ${item.name}`}
                >
                  {MODE_NAME[item.mode] ? (
                    <span className="citizen-mode">{MODE_NAME[item.mode]}</span>
                  ) : null}
                  <span className="citizen-line">{item.value}</span>
                  <span className="citizen-line-name">{item.name}</span>
                </ComboboxItem>
              ))}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>

        {picked ? (
          <>
            <p className="citizen-summary">
              <strong>{vehicles.length}</strong> {vehicles.length === 1 ? "veículo" : "veículos"} da
              linha {picked.value} na rua agora.
            </p>
            <ul className="citizen-vehicles" aria-label={`Veículos da linha ${picked.value}`}>
              {vehicles.map((vehicle) => (
                <li key={vehicle.id}>
                  <Button
                    size="sm"
                    variant="quiet"
                    aria-pressed={vehicle.id === followed}
                    onClick={() => setFollowed(vehicle.id)}
                  >
                    Perto de {vehicle.place} ·{" "}
                    {vehicle.estimated
                      ? "posição estimada pela grade horária"
                      : `${kmh.format(vehicle.speedKmh)} km/h`}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="citizen-summary">
            {snapshot
              ? `${lines.length} linhas em operação agora (ônibus, BRT e metrô). Escolha uma para ver só os veículos dela.`
              : "Carregando linhas…"}
          </p>
        )}
        <SpeedLegend />
        <LiveStatus snapshot={snapshot} status={status} />
      </section>
      <SiteAbout />
    </TrafficMap>
  );
}
