"use client";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@ui-sdk/react/collapsible";
import { Toggle, ToggleGroup, ToggleIcon } from "@ui-sdk/react/toggle";
import { LAYER_HINTS, LAYER_ICONS, LAYER_LABELS } from "@/components/map/traffic-map";
import type { TrafficStatus } from "@/components/map/use-traffic";
import { Button } from "@/components/ui/button";
import { LayersIcon } from "@/components/ui/icons";
import { SiteAboutBody } from "@/components/ui/site-footer";
import { SECTIONS } from "@/lib/traffic/sections";
import { FREE_KMH, SLOW_KMH, type TrafficSnapshot } from "@/lib/traffic/types";
import { MAP_LAYERS, type MapFocus, type MapLayerId } from "@/lib/traffic/view";
import { simulationText } from "./simulation-mode";

const clock = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" });
// The agents' layer belongs to the Prefeitura screen.
const OFFERED: MapLayerId[] = MAP_LAYERS.filter((id) => id !== "agentes");

/**
 * The map's own controls at the end of the phone's sheet, where the floating rail, the section
 * switch and the legend card of a wide screen do not fit: what to draw, where to look, what the
 * colors mean, and where the data comes from. Folded into one row until asked for.
 */
export function MapSettings({
  layers,
  onLayersChange,
  onFocus,
  showSections,
  snapshot,
  status,
}: {
  layers: readonly MapLayerId[];
  onLayersChange: (next: MapLayerId[]) => void;
  onFocus: (focus: MapFocus) => void;
  /** The city sections stand in for an origin: with one, they step out. */
  showSections: boolean;
  snapshot: TrafficSnapshot | null;
  status: TrafficStatus;
}) {
  const time = snapshot ? clock.format(snapshot.fetchedAt * 1000) : null;
  return (
    <section className="sheet-map" aria-label="Mapa">
      {/* One quiet row at the end of the sheet: what it holds is asked for, not shown at once. */}
      <Collapsible>
        <CollapsibleTrigger className="sheet-map-trigger">
          <LayersIcon />
          <span>Camadas e legenda</span>
          <svg viewBox="0 0 16 16" aria-hidden="true" className="sheet-map-chevron">
            <path
              d="m4 6 4 4 4-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </CollapsibleTrigger>
        <CollapsiblePanel className="sheet-map-body">
          {showSections ? (
            <ul className="sheet-sections" aria-label="Trecho da cidade">
              {SECTIONS.map((section) => (
                <li key={section.id}>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="search-chip"
                    onClick={() =>
                      onFocus({
                        kind: "point",
                        lng: section.center[0],
                        lat: section.center[1],
                        zoom: section.zoom,
                        pitch: section.pitch,
                        bearing: section.bearing,
                      })
                    }
                  >
                    {section.label}
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          <ToggleGroup
            multiple
            aria-label="Camadas do mapa"
            className="sheet-layers"
            value={layers.filter((id) => OFFERED.includes(id))}
            onValueChange={(next) =>
              onLayersChange([
                ...(next as MapLayerId[]),
                ...layers.filter((id) => !OFFERED.includes(id)),
              ])
            }
          >
            {OFFERED.map((id) => {
              const Icon = LAYER_ICONS[id];
              return (
                <Toggle key={id} value={id} data-layer={id} title={LAYER_HINTS[id]}>
                  <ToggleIcon className="map-layer-icon">
                    <Icon />
                  </ToggleIcon>
                  <span>{LAYER_LABELS[id]}</span>
                </Toggle>
              );
            })}
          </ToggleGroup>
          <ul className="map-legend-bands sheet-bands" aria-label="Cor do veículo pela velocidade">
            <li data-band="slow">até {SLOW_KMH}</li>
            <li data-band="medium">
              {SLOW_KMH}–{FREE_KMH}
            </li>
            <li data-band="free">{FREE_KMH}+</li>
            <li className="map-legend-unit">km/h</li>
          </ul>
          <p className="sheet-note" role="status">
            {status.state === "error"
              ? "Sem dados da SMTR agora."
              : snapshot?.simulated
                ? `${simulationText(snapshot.simulated)}. Não é ao vivo. O metrô tem a posição estimada pela grade horária. Os trajetos são o planejado de cada linha.`
                : time
                  ? `Ônibus e BRT pelo GPS da SMTR, lido às ${time}. O metrô tem a posição estimada pela grade horária, não é GPS. Os trajetos são o planejado de cada linha.`
                  : "Carregando a frota…"}
          </p>
          <div className="sheet-about">
            <SiteAboutBody />
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </section>
  );
}
