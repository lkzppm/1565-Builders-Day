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
 * replayed as if it were now. It lives inside the legend card, so only a wide screen has it: a
 * phone has no legend card (components/cidadao/map-settings.tsx).
 */
export function SourceSwitch({
  source,
  onSource,
}: {
  source: TrafficSource;
  onSource: (next: TrafficSource) => void;
}) {
  return (
    <SegmentedControl
      aria-label="Fonte dos dados do mapa"
      className="sim-switch"
      value={source}
      onValueChange={(next) => {
        if (next === "live" || next === "replay") onSource(next);
      }}
    >
      <SegmentedControlIndicator />
      <SegmentedControlItem value="live">Ao vivo</SegmentedControlItem>
      <SegmentedControlItem value="replay">Simulação</SegmentedControlItem>
    </SegmentedControl>
  );
}

/**
 * What the simulation has to say over the map. While simulating, a notice with the simulated clock
 * stays on screen (and the legend says "Simulação"), so a replay never reads as live. A phone has
 * no switch: it gets here by /mapa?sim=1 or by the offer below, and leaves by the notice's button.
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
  const offer = !simulating && !error && status.state === "error";
  if (!simulating && !error && !offer) return null;
  return (
    <div className="sim-mode">
      {simulating ? (
        <div className="sim-notice material">
          <p>
            {simulated
              ? simulationText(simulated)
              : "Simulação · carregando o GPS real da SMTR, reexibido"}
          </p>
          <Button
            size="sm"
            variant="secondary"
            className="sim-exit"
            onClick={() => onSource("live")}
          >
            Voltar ao vivo
          </Button>
        </div>
      ) : null}
      {error ? (
        <p className="sim-error material" role="alert">
          {error} Mostrando os dados ao vivo.
        </p>
      ) : null}
      {offer ? (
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
