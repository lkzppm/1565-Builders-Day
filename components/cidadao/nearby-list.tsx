"use client";

import { Button } from "@/components/ui/button";
import type { Chegada } from "@/lib/cidadao/types";
import { arrivalMinutes, distanceText } from "./route-format";

type Props = {
  chegadas: Chegada[];
  /** The reading's time (Unix seconds): minutes count from it, not from the clock. */
  now: number;
  selected: string | null;
  /** The line's terminals ("Jacaré ↔ Copacabana"), for an arrival whose direction is unknown. */
  terminals: (linha: string) => string | null;
  onFollow: (vehicleId: string) => void;
};

/** "Perto de você": the next arrival of each line and direction near the person. Content only. */
export function NearbyList({ chegadas, now, selected, terminals, onFollow }: Props) {
  if (chegadas.length === 0) {
    return <p className="trip-empty">Nenhum ônibus a caminho perto de você nos próximos 30 min.</p>;
  }
  return (
    <ul className="nearby-list" aria-label="Chegadas perto de você">
      {chegadas.map((chegada) => {
        const mins = arrivalMinutes(chegada, now);
        const toward = chegada.destino ? ` para ${chegada.destino}` : "";
        return (
          <li key={`${chegada.linha}-${chegada.destino}-${chegada.id_veiculo}`}>
            <Button
              size="sm"
              variant="quiet"
              className="nearby-row"
              aria-pressed={chegada.id_veiculo === selected}
              aria-label={`${chegada.linha}${toward}, em ${mins === 0 ? "menos de 1 minuto" : `${mins} min`}, a ${distanceText(chegada.metros)} a pé, estimativa. Acompanhar no mapa`}
              onClick={() => onFollow(chegada.id_veiculo)}
            >
              <span className="nearby-line" data-mode={chegada.modo}>
                {chegada.linha}
              </span>
              <span className="nearby-text">
                <span className="nearby-dest">
                  {chegada.destino ? `→ ${chegada.destino}` : (terminals(chegada.linha) ?? "")}
                </span>
                <span className="nearby-meta">a {distanceText(chegada.metros)} · estimativa</span>
              </span>
              <span className="nearby-min">
                <strong>{mins === 0 ? "<1" : mins}</strong> min
              </span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
