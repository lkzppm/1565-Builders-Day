"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { BrtIcon, BusIcon, MetroIcon } from "@/components/ui/icons";
import { nearestPlace } from "@/lib/traffic/places";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import { speedBand } from "@/lib/traffic/types";
import {
  bandWord,
  freshnessText,
  lineSummary,
  lineTitle,
  MODE_LABEL,
  pushSample,
  type SpeedSample,
  sparkPoints,
  trainEstimate,
} from "@/lib/traffic/vehicle-info";

export type VehiclePanelProps = {
  /** The picked vehicle: a bus, a BRT or an estimated metro train, by its id in the reading. */
  vehicleId: string | null;
  snapshot: TrafficSnapshot | null;
  onClose: () => void;
  /** "Ver a linha": the screen shows that whole line. Without it the action is not offered. */
  onShowLine?: (line: string) => void;
  /** Extra content a screen adds at the end of the panel (the Prefeitura's agents above it). */
  children?: ReactNode;
};

const MODE_ICON = { onibus: BusIcon, brt: BrtIcon, metro: MetroIcon } as const;
// The same curve as --ease-out (styles/tokens.css); Motion needs the numbers.
const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const PHONE = "(max-width: 40rem)";

function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}
const isPhone = () => window.matchMedia(PHONE).matches;

/** The picked vehicle in the reading, its last fix when it drops out, and its speeds so far. */
function useVehicle(vehicleId: string | null, snapshot: TrafficSnapshot | null) {
  const live = vehicleId ? (snapshot?.vehicles.find((v) => v.id === vehicleId) ?? null) : null;
  // The last fix seen, so a vehicle that drops out of a reading keeps its facts on screen.
  const [last, setLast] = useState<Vehicle | null>(null);
  const [history, setHistory] = useState<{ id: string; samples: SpeedSample[] }>({
    id: "",
    samples: [],
  });

  useEffect(() => {
    if (!live) return;
    setLast(live);
    setHistory((prev) => ({
      id: live.id,
      samples: pushSample(prev.id === live.id ? prev.samples : [], {
        t: live.timestamp,
        kmh: live.speedKmh,
      }),
    }));
  }, [live]);

  const vehicle = live ?? (last?.id === vehicleId ? last : null);
  return { vehicle, lost: !live, samples: history.id === vehicle?.id ? history.samples : [] };
}

/** What is known about one vehicle, in a bar at the left of the map. */
export function VehiclePanel({
  vehicleId,
  snapshot,
  onClose,
  onShowLine,
  children,
}: VehiclePanelProps) {
  const { vehicle, lost, samples } = useVehicle(vehicleId, snapshot);
  const reduce = useReducedMotion();
  const headingId = useId();
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false);
  const away = phone ? { opacity: 0, y: 24 } : { opacity: 0, x: -24 };

  return (
    <AnimatePresence>
      {vehicleId && vehicle ? (
        <motion.aside
          key="vehicle-panel"
          className="vehicle-panel material"
          // The map keeps a followed vehicle and a searched place clear of this card.
          data-map-pad={phone ? "bottom" : "left"}
          aria-labelledby={headingId}
          initial={reduce ? false : away}
          animate={{ opacity: 1, x: 0, y: 0, transition: { duration: 0.22, ease: EASE_OUT } }}
          exit={reduce ? undefined : { ...away, transition: { duration: 0.15, ease: EASE_OUT } }}
        >
          <PanelBody
            headingId={headingId}
            vehicle={vehicle}
            lost={lost}
            snapshot={snapshot}
            samples={samples}
            onClose={onClose}
            onShowLine={onShowLine}
          >
            {children}
          </PanelBody>
        </motion.aside>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * The same facts with no frame of their own, for a container that already is one: the bottom
 * sheet of the Civil screen on a phone (components/cidadao/citizen-sheet.tsx).
 */
export function VehicleFacts({
  vehicleId,
  snapshot,
  onClose,
  onShowLine,
  children,
}: VehiclePanelProps & { children?: ReactNode }) {
  const { vehicle, lost, samples } = useVehicle(vehicleId, snapshot);
  const headingId = useId();
  if (!vehicleId || !vehicle) return null;
  return (
    <section className="vehicle-facts sheet-panel" aria-labelledby={headingId}>
      <div className="route-scroll">
        <PanelBody
          headingId={headingId}
          vehicle={vehicle}
          lost={lost}
          snapshot={snapshot}
          samples={samples}
          onClose={onClose}
          onShowLine={onShowLine}
        />
        {children}
      </div>
    </section>
  );
}

function PanelBody({
  headingId,
  vehicle,
  lost,
  snapshot,
  samples,
  onClose,
  onShowLine,
  children,
}: {
  headingId: string;
  vehicle: Vehicle;
  lost: boolean;
  snapshot: TrafficSnapshot | null;
  samples: SpeedSample[];
  onClose: () => void;
  onShowLine?: (line: string) => void;
  children?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const estimated = Boolean(vehicle.estimated);
  const { title, terminals } = lineTitle(vehicle);
  const Icon = MODE_ICON[vehicle.mode];
  const band = vehicle.speedKmh < 1 ? "slow" : speedBand(vehicle.speedKmh);
  const summary = lineSummary(snapshot, vehicle);
  const train = estimated ? trainEstimate(vehicle) : null;
  const place = nearestPlace(vehicle.lng, vehicle.lat).name;

  // Mounts once per opening: switching vehicles keeps focus where the person is.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, []);

  // Not a modal: Escape closes it from the panel or the map, not while typing in the search.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const active = document.activeElement;
      const fromPanel = active && root.current?.contains(active);
      const fromMap = !active || active === document.body || active.closest(".traffic-map-canvas");
      if (fromPanel || fromMap) closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const lineFacts = summary
    ? estimated
      ? `${summary.count} ${summary.count === 1 ? "trem" : "trens"} na linha · média ${summary.avgKmh} km/h`
      : `${summary.count} ${summary.count === 1 ? "veículo" : "veículos"} na linha · média ${summary.avgKmh} km/h`
    : null;

  return (
    <div ref={root} className="vp">
      <div className="vp-head">
        <span className="vp-mode" data-mode={vehicle.mode}>
          <Icon aria-hidden="true" />
          {MODE_LABEL[vehicle.mode]}
        </span>
        <Button
          variant="quiet"
          size="sm"
          iconOnly
          aria-label="Fechar"
          className="vp-close"
          onClick={onClose}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" className="vp-close-icon">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </Button>
      </div>

      <h2 ref={heading} id={headingId} tabIndex={-1} className="vp-title">
        {title ?? "Sem linha"}
      </h2>
      {terminals ? <p className="vp-terminals">{terminals}</p> : null}
      <p className="vp-id">{estimated ? `Trem ${vehicle.id}` : `Veículo ${vehicle.id}`}</p>

      {estimated ? <p className="vp-note">Posição estimada pela grade horária</p> : null}
      {lost ? (
        <p className="vp-note vp-lost">
          {estimated ? "Fora da grade nesta leitura" : "Sem sinal nesta leitura"}
        </p>
      ) : null}

      <div className="vp-speed" data-band={band}>
        <span className="vp-speed-value">{Math.round(vehicle.speedKmh)}</span>
        <span className="vp-speed-unit">km/h</span>
        <span className="vp-speed-band">
          {bandWord(vehicle.speedKmh)}
          {estimated ? " · estimada" : null}
        </span>
      </div>

      <ul className="vp-facts">
        {train ? (
          <>
            <li>Sentido {train.heading}</li>
            {train.station ? (
              <li>
                {train.atStation ? "Na estação" : "Próxima estação"} {train.station}{" "}
                <span className="vp-muted">(estimado)</span>
              </li>
            ) : null}
          </>
        ) : null}
        <li>Perto de {place}</li>
        {estimated ? null : <Freshness timestamp={vehicle.timestamp} />}
        {lineFacts ? <li>{lineFacts}</li> : null}
      </ul>

      <Sparkline samples={samples} estimated={estimated} />

      {onShowLine && vehicle.line ? (
        <Button
          variant="secondary"
          size="sm"
          className="vp-action"
          onClick={() => vehicle.line && onShowLine(vehicle.line)}
        >
          Ver a linha {estimated ? vehicle.line.replace(/^L/, "") : vehicle.line}
        </Button>
      ) : null}
      {children}
    </div>
  );
}

/** "GPS há 18 s", ticking. The clock is read in an effect: render stays pure for prerendering. */
function Freshness({ timestamp }: { timestamp: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now() / 1000);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  if (now === null) return null;
  return <li className="vp-fresh">{freshnessText(timestamp, now)}</li>;
}

const SPARK_W = 120;
const SPARK_H = 28;

function Sparkline({ samples, estimated }: { samples: SpeedSample[]; estimated: boolean }) {
  // One reading is a dot, not a history: the line appears with the second.
  if (samples.length < 2) return null;
  const points = sparkPoints(samples, SPARK_W, SPARK_H);
  const end = (points.split(" ").at(-1) ?? "0,0").split(",").map(Number);
  const speeds = samples.map((s) => Math.round(s.kmh));
  const summary = `Velocidade${estimated ? " estimada" : ""} nas últimas ${samples.length} leituras: ${speeds.join(", ")} km/h`;
  return (
    <figure className="vp-spark">
      <svg
        viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={summary}
      >
        <polyline points={points} vectorEffect="non-scaling-stroke" />
        <circle cx={end[0]} cy={end[1]} r="2.5" />
      </svg>
      <figcaption>desde que você abriu</figcaption>
    </figure>
  );
}
