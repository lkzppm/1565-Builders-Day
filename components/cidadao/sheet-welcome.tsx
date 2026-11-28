"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

type Props = {
  /** "Rotas" (the "De" and "Para" bars) or "Linhas e veículos" (the single bar). */
  route: boolean;
  /** The location is being read. */
  asking: boolean;
  /** Why there is no origin (trip-fields.tsx: originProblem), when something went wrong. */
  problem: string | null;
  /** There is an origin, and the lines' paths are still loading. */
  loading: boolean;
  onLocate: () => void;
  onMark: () => void;
  /** What closes the sheet's content (the map's controls). */
  after?: ReactNode;
};

/**
 * What the phone's sheet says before there is anything to list. Folded, it is one question and
 * the one action that answers it; the other ways to say where you are wait under the fold. The
 * sheet never closes, so it never sits empty.
 */
export function SheetWelcome({ route, asking, problem, loading, onLocate, onMark, after }: Props) {
  const failed = route && !loading && problem !== null && !asking;
  const title = loading
    ? "Carregando as linhas…"
    : !route
      ? "Qual linha você procura?"
      : failed
        ? "De onde você sai?"
        : asking
          ? "Procurando você…"
          : "Quando chega o próximo ônibus?";
  // Read out as it changes. While the phone is being located it has nothing to show: the title
  // and the button already say it.
  const status = loading
    ? "Lendo os trajetos e a posição da frota."
    : !route
      ? "Escreva o número da linha ou do veículo no campo acima."
      : failed
        ? problem
        : asking
          ? "Aguardando a localização do aparelho."
          : null;
  const canLocate = route && !loading && !failed;
  return (
    <section className="sheet-panel sheet-welcome" aria-label={title}>
      <header className="sheet-head">
        <h2 className="sheet-title">{title}</h2>
        {status ? (
          <p className={canLocate ? "sr-only" : "sheet-sub"} role="status">
            {status}
          </p>
        ) : null}
        {canLocate ? (
          <Button variant="glow" disabled={asking} onClick={onLocate}>
            {asking ? "Procurando…" : "Usar minha localização"}
          </Button>
        ) : null}
      </header>
      <div className="route-scroll">
        {route && !loading ? (
          <>
            <Button variant={failed ? "primary" : "secondary"} onClick={onMark}>
              Marcar no mapa
            </Button>
            <p className="sheet-note">
              Ou escreva de onde você sai no campo De. Sua localização não sai do aparelho.
            </p>
          </>
        ) : null}
        {after}
      </div>
    </section>
  );
}
