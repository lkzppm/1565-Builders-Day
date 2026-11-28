import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import type { ReactNode } from "react";
import { InfoIcon } from "@/components/ui/icons";
import { SiteAboutBody } from "@/components/ui/site-footer";
import { FREE_KMH, SLOW_KMH, type TrafficSnapshot } from "@/lib/traffic/types";
import type { TrafficStatus } from "./use-traffic";

const clock = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" });
// A replayed reading carries its own clock, in Rio's time whatever the browser's zone.
const rioClock = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Sao_Paulo",
});

/**
 * The map's legend: a small card at the bottom left of a wide screen (a phone has it at the end of
 * its sheet). The longer notes, the estimate labels and the credits wait one press away.
 */
export function MapLegend({
  snapshot,
  status,
  children,
}: {
  snapshot: TrafficSnapshot | null;
  status: TrafficStatus;
  /** A control of the screen's own, between the status line and the bands (the Civil screen's
   * "Ao vivo | Simulação" switch). */
  children?: ReactNode;
}) {
  const failed = status.state === "error";
  const time = snapshot ? clock.format(snapshot.fetchedAt * 1000) : null;
  // A replay is not live: the line names it, with the simulated clock.
  const simulated = snapshot?.simulated;
  const reading = simulated
    ? `, reexibido de ${simulated.label} (simulação, não é ao vivo)`
    : time
      ? `, lido às ${time}`
      : "";
  return (
    <section className="map-legend material" aria-label="Legenda" data-state={status.state}>
      <div className="map-legend-row">
        <p className="map-legend-live" role="status">
          {failed ? (
            <>
              <span className="map-legend-error-dot" aria-hidden="true" />
              Sem dados da SMTR agora
            </>
          ) : simulated ? (
            <>
              <span className="map-legend-sim-dot" aria-hidden="true" />
              Simulação · {rioClock.format(simulated.at * 1000)}
            </>
          ) : time ? (
            <>
              <span className="live-dot" aria-hidden="true" />
              Ao vivo · {time}
            </>
          ) : (
            "Carregando…"
          )}
        </p>
        <Popover>
          <PopoverTrigger className="map-legend-info" aria-label="Sobre os dados do mapa">
            <InfoIcon />
          </PopoverTrigger>
          <PopoverContent side="top" align="start" sideOffset={10} className="site-about">
            <PopoverTitle className="site-about-title">Sobre os dados</PopoverTitle>
            <PopoverDescription className="site-about-text">
              Ônibus e BRT pelo GPS da SMTR{reading}. Metrô com posição estimada pela grade horária,
              não é GPS. Trajetos: trajeto planejado das linhas. Endereços digitados na busca são
              consultados, pelo nosso servidor, no Photon (OpenStreetMap) e no localizador de
              endereços da Prefeitura (SIURB); no Nominatim (OpenStreetMap) só ao apertar Enter, se
              os dois não acharem nada.
            </PopoverDescription>
            <p className="site-about-text">
              Cor do veículo é a velocidade: até {SLOW_KMH} km/h, de {SLOW_KMH} a {FREE_KMH} km/h,
              acima de {FREE_KMH} km/h.
            </p>
            {failed ? <p className="site-about-text text-danger">{status.message}</p> : null}
            <hr className="map-legend-rule" />
            <SiteAboutBody />
          </PopoverContent>
        </Popover>
      </div>
      {children}
      <ul className="map-legend-bands" aria-label="Velocidade dos veículos">
        <li data-band="slow">até {SLOW_KMH}</li>
        <li data-band="medium">
          {SLOW_KMH}–{FREE_KMH}
        </li>
        <li data-band="free">{FREE_KMH}+</li>
        <li className="map-legend-unit">km/h</li>
      </ul>
    </section>
  );
}
