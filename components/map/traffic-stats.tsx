import { METRO_LINES } from "@/lib/traffic/metro";
import { FREE_KMH, SLOW_KMH, type TrafficSnapshot } from "@/lib/traffic/types";
import type { TrafficStatus } from "./use-traffic";

const time = new Intl.DateTimeFormat("pt-BR", { timeStyle: "medium" });
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** The live numbers and the speed legend, drawn over the map. */
export function TrafficStats({
  snapshot,
  status,
}: {
  snapshot: TrafficSnapshot | null;
  status: TrafficStatus;
}) {
  // GPS fixes only: estimated trains are not measured traffic.
  const vehicles = (snapshot?.vehicles ?? []).filter((vehicle) => !vehicle.estimated);
  const average = vehicles.length
    ? vehicles.reduce((sum, vehicle) => sum + vehicle.speedKmh, 0) / vehicles.length
    : null;
  const slow = vehicles.filter((vehicle) => vehicle.speedKmh < SLOW_KMH).length;
  return (
    <section className="traffic-panel material" aria-label="Trânsito agora">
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
      <SpeedLegend />
      <LiveStatus snapshot={snapshot} status={status} />
    </section>
  );
}

export function SpeedLegend() {
  return (
    <>
      <ul className="traffic-legend" aria-label="Legenda de velocidade">
        <li data-band="slow">até {SLOW_KMH} km/h</li>
        <li data-band="medium">
          {SLOW_KMH} a {FREE_KMH} km/h
        </li>
        <li data-band="free">acima de {FREE_KMH} km/h</li>
      </ul>
      <ul className="traffic-legend metro-legend" aria-label="Legenda das linhas de ônibus">
        <li data-line="onibus">Linhas de ônibus</li>
        <li data-line="brt">Corredores BRT</li>
        <li className="metro-legend-note">Trajeto planejado no GTFS da SMTR</li>
      </ul>
      <ul className="traffic-legend metro-legend" aria-label="Legenda do metrô">
        {METRO_LINES.map((line) => (
          <li key={line.id} data-line={line.id}>
            Linha {line.id.slice(1)}
          </li>
        ))}
        <li className="metro-legend-note">Metrô: posição estimada pela grade horária</li>
      </ul>
    </>
  );
}

export function LiveStatus({
  snapshot,
  status,
}: {
  snapshot: TrafficSnapshot | null;
  status: TrafficStatus;
}) {
  return (
    <p className="traffic-status" role="status">
      {status.state === "error" ? (
        <span className="text-danger">Sem dados da SMTR agora ({status.message}).</span>
      ) : snapshot ? (
        <>
          <span className="live-dot" aria-hidden="true" /> GPS de ônibus e BRT, atualizado às{" "}
          {time.format(snapshot.fetchedAt * 1000)}. Metrô estimado pela grade horária, sem GPS.
        </>
      ) : (
        "Carregando posições…"
      )}
    </p>
  );
}
