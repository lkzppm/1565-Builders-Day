"use client";

import { motion } from "motion/react";
import { Button } from "@/components/ui/button";
import type { SearchIndex, SearchResult } from "@/lib/search";
import { FADE_EXIT, useGlide, useLeaving } from "./presence";
import { focusCenter, kindTag } from "./search-state";

const kmh = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });

export type FollowVehicle = {
  id: string;
  place: string;
  speedKmh: number;
  estimated: boolean;
};

/** The picked line's vehicles and which one is selected (the map rings and follows it). */
export type Follow = {
  vehicles: FollowVehicle[];
  selected: string | null;
  onSelect: (id: string) => void;
};

type Props = {
  result: SearchResult;
  index: SearchIndex;
  follow: Follow;
  /** "Como chegar", for a place or a station. */
  onRoute?: () => void;
  onPick: (result: SearchResult) => void;
};

/** What was found, attached above the search bar: compact, and only what the kind needs. */
export function SearchResultCard({ result, index, follow, onRoute, onPick }: Props) {
  const isLine = result.kind === "linha" || result.kind === "metro";
  const leaving = useLeaving();
  const glide = useGlide();
  return (
    <motion.section
      {...glide}
      className="search-card material"
      aria-label={`Resultado: ${result.title}`}
      inert={leaving}
      exit={FADE_EXIT}
    >
      <header className="search-card-head">
        <span className="search-tag" data-kind={result.kind} data-mode={result.mode ?? undefined}>
          {kindTag(result)}
        </span>
        <h2 className="search-card-title">{result.title}</h2>
        <p className="search-card-subtitle">{result.subtitle}</p>
      </header>
      {isLine ? (
        <LineBody result={result} follow={follow} />
      ) : (
        <>
          <PlaceBody result={result} index={index} onPick={onPick} />
          {onRoute ? (
            <Button variant="primary" size="sm" className="route-start" onClick={onRoute}>
              Como chegar
            </Button>
          ) : null}
        </>
      )}
    </motion.section>
  );
}

function LineBody({ result, follow }: { result: SearchResult; follow: Follow }) {
  const count = follow.vehicles.length;
  const noun = result.estimated
    ? count === 1
      ? "trem"
      : "trens"
    : count === 1
      ? "veículo"
      : "veículos";
  return (
    <>
      <p className="search-card-meta">
        <strong>{count}</strong> {noun} agora
        <span className="search-card-note">
          {result.estimated
            ? "posição estimada pela grade horária"
            : "GPS · linha no trajeto planejado"}
        </span>
      </p>
      {count > 0 ? (
        <ul className="search-vehicles" aria-label={`Veículos da linha ${result.title}`}>
          {follow.vehicles.map((vehicle) => (
            <li key={vehicle.id}>
              <Button
                size="sm"
                variant="quiet"
                aria-pressed={vehicle.id === follow.selected}
                onClick={() => follow.onSelect(vehicle.id)}
              >
                Perto de {vehicle.place} ·{" "}
                {vehicle.estimated ? "estimada" : `${kmh.format(vehicle.speedKmh)} km/h`}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function PlaceBody({
  result,
  index,
  onPick,
}: {
  result: SearchResult;
  index: SearchIndex;
  onPick: (result: SearchResult) => void;
}) {
  const center = focusCenter(result.focus);
  const lines = index
    .near(center.lng, center.lat, result.kind === "estacao" ? 300 : undefined)
    .slice(0, 10);
  if (lines.length === 0) return null;
  return (
    <div className="search-card-lines">
      <p className="search-card-note">Linhas que passam por aqui · pelo trajeto planejado</p>
      <ul className="search-chips" aria-label="Linhas próximas">
        {lines.map((line) => (
          <li key={line.id}>
            <Button
              size="sm"
              variant="secondary"
              className="search-chip"
              aria-label={`Linha ${line.title}, ${line.subtitle}`}
              onClick={() => onPick(line)}
            >
              <span
                className="search-chip-dot"
                data-kind={line.kind}
                data-mode={line.mode ?? undefined}
              />
              {line.title}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
