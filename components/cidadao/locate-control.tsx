"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { LocationState } from "@/lib/cidadao/types";
import { LocateIcon } from "./trip-fields";

type Props = {
  location: LocationState;
  imprecise: boolean;
  /** The origin in use is the GPS. */
  active: boolean;
  onLocate: () => Promise<LocationState>;
  onMark: () => void;
};

function failure(location: LocationState, imprecise: boolean): string | null {
  if (location.state === "outside")
    return "Você parece estar fora do Rio. Marque no mapa onde está.";
  if (imprecise && location.state !== "live") {
    return "Localização imprecisa. Marque no mapa onde você está.";
  }
  if (location.state === "denied" || location.state === "unavailable") {
    return "Sem acesso à localização. Marque no mapa onde você está.";
  }
  return null;
}

/** The round "Minha localização" over the map, and what to do when the position cannot be read. */
export function LocateControl({ location, imprecise, active, onLocate, onMark }: Props) {
  // The message answers this button's own press, not a failure that happened elsewhere.
  const [asked, setAsked] = useState(false);
  const message = asked ? failure(location, imprecise) : null;
  const asking = location.state === "asking";
  return (
    <div className="locate-control">
      {message ? (
        <div className="locate-message material" aria-live="polite">
          <p>{message}</p>
          <div className="locate-message-actions">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setAsked(false);
                onMark();
              }}
            >
              Marcar no mapa
            </Button>
            <Button size="sm" variant="quiet" onClick={() => setAsked(false)}>
              Fechar
            </Button>
          </div>
        </div>
      ) : null}
      <Button
        variant="secondary"
        iconOnly
        className="locate-button"
        data-state={asking ? "asking" : active ? "on" : "off"}
        aria-label="Minha localização"
        aria-busy={asking || undefined}
        onClick={() => {
          setAsked(true);
          void onLocate();
        }}
      >
        <LocateIcon aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Under the section switch while the next map click marks a place. */
export function PickHint({
  target,
  outside,
  onCancel,
}: {
  target: "from" | "to";
  outside: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="pick-hint material" aria-live="polite">
      <p>
        {outside
          ? "Esse ponto fica fora do Rio. Toque dentro da cidade."
          : target === "from"
            ? "Toque no mapa de onde você sai"
            : "Toque no mapa para onde você vai"}
      </p>
      <Button size="sm" variant="quiet" onClick={onCancel}>
        Cancelar
      </Button>
    </div>
  );
}
