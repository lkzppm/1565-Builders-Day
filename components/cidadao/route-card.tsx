"use client";

import type { ReactNode, SVGProps } from "react";
import { Button } from "@/components/ui/button";
import { HONESTY } from "./route-format";

/**
 * The cards that hold "Ir" and "Perto de você" above the bars. The content inside them
 * (trip-options, nearby-list) has no position of its own, so the phone's bottom sheet can hold it.
 */
export function RouteCard({
  informed,
  children,
}: {
  /** The origin was typed or marked on the map, not read from the GPS. */
  informed: boolean;
  children: ReactNode;
}) {
  return (
    <section className="search-card route-card material" aria-label="Como chegar">
      <header className="route-card-head">
        <h2 className="route-card-title">Como chegar</h2>
        {informed ? <span className="route-card-note">origem informada por você</span> : null}
      </header>
      <div className="route-scroll">{children}</div>
      <p className="route-honesty">{HONESTY}</p>
    </section>
  );
}

export function NearbyCard({
  informed,
  children,
  onClose,
}: {
  /** The origin was typed or marked on the map, not read from the GPS. */
  informed: boolean;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <section className="search-card route-card material" aria-label="Perto de você">
      <header className="route-card-head">
        <h2 className="route-card-title">Perto de você</h2>
        {informed ? <span className="route-card-note">origem informada por você</span> : null}
        <Button
          size="sm"
          variant="quiet"
          iconOnly
          className="route-close"
          aria-label="Fechar perto de você"
          onClick={onClose}
        >
          <CloseIcon aria-hidden="true" />
        </Button>
      </header>
      <div className="route-scroll">{children}</div>
      <p className="route-honesty">
        Estimativa pela posição e velocidade dos ônibus agora (GPS), embarque aproximado. Sua
        localização não sai do aparelho.
      </p>
    </section>
  );
}

function CloseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      {...props}
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}
