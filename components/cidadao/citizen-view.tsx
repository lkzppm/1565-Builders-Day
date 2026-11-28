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
import type { MapHighlight } from "@/lib/agent/events";
import { nearestPlace } from "@/lib/traffic/places";

const kmh = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

/** For someone at a bus stop: pick a line, see where its vehicles are right now. */
export function CitizenView() {
  const { snapshot, status } = useTraffic();
  const [line, setLine] = useState<string | null>(null);
  // The vehicle being followed: its pin is re-derived from every new reading, so it moves with it.
  const [followed, setFollowed] = useState<string | null>(null);

  const lines = useMemo(() => {
    const seen = new Map<string, { name: string; brt: boolean; count: number }>();
    for (const vehicle of snapshot?.vehicles ?? []) {
      if (!vehicle.line) continue;
      const entry = seen.get(vehicle.line) ?? {
        name: vehicle.lineName ?? "",
        brt: vehicle.mode === "brt",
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
    <TrafficMap snapshot={snapshot} line={line} highlights={highlights}>
      <section className="traffic-panel material" aria-label="Onde está o meu ônibus">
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
                  {item.brt ? "BRT " : ""}
                  {item.value} · {item.name}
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
                    Perto de {vehicle.place} · {kmh.format(vehicle.speedKmh)} km/h
                  </Button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="citizen-summary">
            {snapshot
              ? `${lines.length} linhas de ônibus e BRT em operação. Escolha uma para ver só os veículos dela.`
              : "Carregando linhas…"}
          </p>
        )}
        <SpeedLegend />
        <LiveStatus snapshot={snapshot} status={status} />
      </section>
    </TrafficMap>
  );
}
