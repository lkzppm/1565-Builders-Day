"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

type Props = {
  /** Route mode (the "De" and "Para" bars) or the single search bar for lines. */
  route: boolean;
  /** The location is being read. */
  asking: boolean;
  /** Why there is no origin (trip-fields.tsx: originProblem), when something went wrong. */
  problem: string | null;
  /** There is an origin, and the lines' paths are still loading. */
  loading: boolean;
  onLocate: () => void;
  onMark: () => void;
  onStartRoute: () => void;
  /** What closes the sheet's content (the map's controls). */
  after?: ReactNode;
};

/**
 * What the phone's sheet says before there is anything to list: how to tell the app where you
 * are, in route mode, or what the single bar looks for. The sheet never closes, so it never sits
 * empty.
 */
export function SheetWelcome({
  route,
  asking,
  problem,
  loading,
  onLocate,
  onMark,
  onStartRoute,
  after,
}: Props) {
  const copy = loading
    ? {
        eyebrow: "Perto de você",
        title: "Carregando as linhas…",
        text: "Lendo os trajetos e a posição da frota.",
      }
    : !route
      ? {
          eyebrow: "Buscar",
          title: "Qual linha você procura?",
          text: "Escreva o número da linha, uma estação ou um lugar no campo acima e veja onde os veículos estão agora.",
        }
      : problem && !asking
        ? { eyebrow: "Perto de você", title: "De onde você sai?", text: problem }
        : {
            eyebrow: "Perto de você",
            title: asking ? "Procurando você…" : "Quando chega o próximo ônibus?",
            text: asking
              ? "Aguardando a localização do aparelho."
              : "Diga de onde você sai, no campo De ou pela sua localização, e veja as linhas que passam perto e em quantos minutos chegam.",
          };
  const failed = route && problem !== null && !asking;
  return (
    <section className="sheet-panel sheet-welcome" aria-label={copy.eyebrow}>
      <header className="sheet-head">
        <p className="sheet-eyebrow">{copy.eyebrow}</p>
        <h2 className="sheet-title">{copy.title}</h2>
        <p className="sheet-sub" role="status">
          {copy.text}
        </p>
      </header>
      <div className="route-scroll">
        {loading ? null : route ? (
          <>
            <div className="sheet-actions">
              {failed ? null : (
                <Button variant="glow" disabled={asking} onClick={onLocate}>
                  {asking ? "Procurando…" : "Usar minha localização"}
                </Button>
              )}
              <Button variant={failed ? "primary" : "secondary"} onClick={onMark}>
                Marcar no mapa
              </Button>
            </div>
            <p className="sheet-note">
              Sua localização não sai do aparelho: ela só serve para achar as linhas e as chegadas
              perto de você.
            </p>
          </>
        ) : (
          <div className="sheet-actions">
            <Button variant="secondary" onClick={onStartRoute}>
              Traçar uma rota
            </Button>
          </div>
        )}
        {after}
      </div>
    </section>
  );
}
