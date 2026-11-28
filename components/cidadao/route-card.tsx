"use client";

import { motion } from "motion/react";
import type { ReactNode, SVGProps } from "react";
import { Button } from "@/components/ui/button";
import { FADE_EXIT, useGlide, useLeaving } from "./presence";

/**
 * The panels that hold the trip options and "Perto de você". On a wide screen they sit at the
 * left, clear of the route they describe ("side"); below 64rem they stack above the bars ("stack");
 * below 60rem they are what the phone's bottom sheet shows ("sheet": no frame of their own, the
 * head stays in view when the sheet is folded, and everything under it scrolls).
 */
export type Placement = "side" | "stack" | "sheet";

function Panel({
  placement,
  label,
  head,
  foot,
  after,
  children,
}: {
  placement: Placement;
  label: string;
  head: ReactNode;
  foot: string;
  /** In the sheet: what follows the content (the map's controls). */
  after?: ReactNode;
  children: ReactNode;
}) {
  const leaving = useLeaving();
  const glide = useGlide();
  if (placement === "sheet") {
    return (
      <section className="route-card sheet-panel" aria-label={label}>
        <header className="route-card-head">{head}</header>
        <div className="route-scroll">
          {children}
          <p className="route-honesty">{foot}</p>
          {after}
        </div>
      </section>
    );
  }
  return (
    <motion.section
      {...(placement === "stack" ? glide : {})}
      className={`route-card material ${placement === "side" ? "side-panel" : "search-card"}`}
      aria-label={label}
      data-map-pad={placement === "side" ? "left" : undefined}
      inert={leaving}
      exit={FADE_EXIT}
    >
      <header className="route-card-head">{head}</header>
      <div className="route-scroll">{children}</div>
      <p className="route-honesty">{foot}</p>
    </motion.section>
  );
}

export function RouteCard({
  placement,
  informed,
  honesty,
  after,
  children,
}: {
  placement: Placement;
  /** The origin was typed or marked on the map, not read from the GPS. */
  informed: boolean;
  honesty: string;
  after?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Panel
      placement={placement}
      label="Como chegar"
      foot={honesty}
      after={after}
      head={
        <>
          <h2 className="route-card-title">Como chegar</h2>
          {informed ? <span className="route-card-note">origem informada por você</span> : null}
        </>
      }
    >
      {children}
    </Panel>
  );
}

export function NearbyCard({
  placement,
  informed,
  after,
  children,
  onClose,
}: {
  placement: Placement;
  informed: boolean;
  after?: ReactNode;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <Panel
      placement={placement}
      label="Perto de você"
      after={after}
      foot="Estimativa pelo GPS dos ônibus agora, embarque aproximado. Sua localização não sai do aparelho."
      head={
        <>
          <h2 className="route-card-title">Perto de você</h2>
          {informed ? <span className="route-card-note">origem informada por você</span> : null}
          {/* The sheet is folded, never closed: it has no cross. */}
          {placement === "sheet" ? null : (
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
          )}
        </>
      }
    >
      {children}
    </Panel>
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
