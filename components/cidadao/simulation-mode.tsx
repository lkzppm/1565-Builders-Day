"use client";

import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import type { TrafficSource, TrafficStatus } from "@/components/map/use-traffic";
import { Button } from "@/components/ui/button";
import type { TrafficSnapshot } from "@/lib/traffic/types";

const clock = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Sao_Paulo",
});

/** "Simulação · sábado, 21/11/2026, 10:42 · GPS real da SMTR, reexibido": the simulated clock. */
export function simulationText(simulated: NonNullable<TrafficSnapshot["simulated"]>): string {
  return `Simulação · ${simulated.label}, ${clock.format(simulated.at * 1000)} · GPS real da SMTR, reexibido`;
}

/**
 * Where the map's vehicles come from: the SMTR feeds now, or a past Saturday of real SMTR GPS
 * replayed as if it were now. While simulating, a notice with the simulated clock stays on screen
 * (and the legend's "Ao vivo" line is hidden, styles/cidadao.css), so a replay never reads as live.
 */
export function SimulationMode({
  source,
  snapshot,
  status,
  error,
  onSource,
}: {
  source: TrafficSource;
  snapshot: TrafficSnapshot | null;
  status: TrafficStatus;
  /** Why the last replay request failed; the view has gone back to live. */
  error: string | null;
  onSource: (next: TrafficSource) => void;
}) {
  const simulating = source === "replay";
  const simulated = simulating ? snapshot?.simulated : undefined;
  return (
    <div className="sim-mode" data-sim={simulating ? "" : undefined}>
      <div className="sim-switch material">
        <SegmentedControl
          aria-label="Fonte dos dados do mapa"
          value={source}
          onValueChange={(next) => {
            if (next === "live" || next === "replay") onSource(next);
          }}
        >
          <SegmentedControlIndicator />
          <SegmentedControlItem value="live">Ao vivo</SegmentedControlItem>
          <SegmentedControlItem value="replay">Simulação</SegmentedControlItem>
        </SegmentedControl>
      </div>
      {simulating ? (
        <p className="sim-notice material">
          {simulated
            ? simulationText(simulated)
            : "Simulação · carregando o GPS real da SMTR, reexibido"}
        </p>
      ) : null}
      {error ? (
        <p className="sim-error material" role="alert">
          {error} Mostrando os dados ao vivo.
        </p>
      ) : null}
      {!simulating && !error && status.state === "error" ? (
        <div className="sim-offer material">
          <p>Sem dados ao vivo da SMTR agora.</p>
          <Button size="sm" variant="secondary" onClick={() => onSource("replay")}>
            Ver simulação com dados reais
          </Button>
        </div>
      ) : null}
    </div>
  );
}
