"use client";

import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@ui-sdk/react/autocomplete";
import {
  type ReactNode,
  type SVGProps,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "@/components/ui/button";
import type { SearchIndex, SearchResult } from "@/lib/search";
import { type Follow, SearchResultCard } from "./search-result-card";
import { kindTag } from "./search-state";
import { placeResults, RouteIcon } from "./trip-fields";

/** "12 agora", or for the metro, whose trains come from the timetable, "4 estimados". */
function countLabel(result: SearchResult): string | null {
  if (result.vehicles === null) return null;
  if (result.estimated)
    return `${result.vehicles} ${result.vehicles === 1 ? "estimado" : "estimados"}`;
  return `${result.vehicles} agora`;
}

// The suggestions never scroll: they show as many results as fit above the bar, fewer on a short
// viewport (a phone with its keyboard up, a landscape phone).
const SHORT_VIEWPORT = "(max-height: 38rem)";
const subscribeShort = (onChange: () => void) => {
  const query = window.matchMedia(SHORT_VIEWPORT);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const isShort = () => window.matchMedia(SHORT_VIEWPORT).matches;

type Props = {
  index: SearchIndex;
  /** The picked result, refreshed from the current reading. */
  picked: SearchResult | null;
  follow: Follow;
  /** "Como chegar" on a picked place. */
  onRoute?: () => void;
  /** "Traçar rota" at the start of the bar: route mode before a destination is picked. */
  onStartRoute?: () => void;
  /**
   * Route mode: the origin bar stacked above this one (built with the same cap on suggestions),
   * the swap button between them, and the trip card above both. This bar becomes "Para".
   */
  route?: {
    card: ReactNode;
    originBar: (limit: number) => ReactNode;
    swap: ReactNode;
    /** The destination's label when it is not the picked result (after a swap). */
    destinationLabel: string | null;
  } | null;
  /** Shown above the bar while nothing is picked ("Perto de você"). */
  idleCard?: ReactNode;
  onPick: (result: SearchResult) => void;
  onClear: () => void;
};

/** The floating search at the bottom of the Civil screen: a chat-like bar, its result card above. */
export function CitizenSearch({
  index,
  picked,
  follow,
  onRoute,
  onStartRoute,
  route,
  idleCard,
  onPick,
  onClear,
}: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  // State, not a ref: the suggestions are positioned against the bar once it exists.
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // A pick made elsewhere (the vehicle panel's "Ver a linha", a swap) shows in the bar too.
  const shownLabel = route?.destinationLabel ?? picked?.title ?? null;
  const shownKey = `${picked?.id ?? ""}|${shownLabel ?? ""}`;
  const [shown, setShown] = useState("|");
  if (shownKey !== shown) {
    setShown(shownKey);
    if (shownLabel) setQuery(shownLabel);
  }
  // Only a highlight the keyboard moved counts for Enter; otherwise Enter takes the first result.
  const keyboardHighlight = useRef<string | null>(null);
  const limit = useSyncExternalStore(subscribeShort, isShort, () => false) ? 4 : 6;
  const routing = Boolean(route);
  // As "Para", the bar looks for places only: a line is not somewhere to go.
  const results = useMemo(
    () => (routing ? placeResults(index, query, limit) : index.search(query, limit)),
    [index, query, limit, routing],
  );

  function pick(result: SearchResult) {
    setQuery(result.title);
    setOpen(false);
    onPick(result);
  }

  function clear() {
    setQuery("");
    // Focus stays on the round button (the same element, now "Buscar"): moving it to the field
    // would open the suggestions over the map the person just cleared.
    onClear();
  }

  // The round button: clears what is shown, or searches what is typed, or opens the suggestions.
  const showsPick = shownLabel !== null && query === shownLabel;

  return (
    <div className="citizen-search">
      {route ? (
        route.card
      ) : picked ? (
        <SearchResultCard
          key={picked.id}
          result={picked}
          index={index}
          follow={follow}
          onRoute={onRoute}
          onPick={pick}
        />
      ) : (
        idleCard
      )}
      <div className="search-bars" data-route={routing || undefined}>
        {route?.originBar(limit)}
        {route?.swap}
        <Autocomplete
          value={query}
          onValueChange={(next, details) => {
            const chosen = details.item ? index.byId(details.item.value) : null;
            if (chosen) pick(chosen);
            else setQuery(next);
          }}
          open={open}
          onOpenChange={setOpen}
          onSubmit={(_, details) => {
            details.event?.preventDefault();
            if (results[0]) pick(results[0]);
          }}
          onHighlight={(value, details) => {
            keyboardHighlight.current =
              value && details.event instanceof KeyboardEvent ? value : null;
          }}
          filter={false}
          autoHighlight
          openOnFocus
          modal={false}
        >
          <div className="search-bar material" ref={setBar}>
            {route ? (
              <span className="trip-bar-key" aria-hidden="true">
                Para
              </span>
            ) : onStartRoute ? (
              <Button
                variant="quiet"
                iconOnly
                className="search-bar-route"
                aria-label="Traçar rota"
                onClick={onStartRoute}
              >
                <RouteIcon aria-hidden="true" />
              </Button>
            ) : (
              <SearchIcon className="search-bar-icon" aria-hidden="true" />
            )}
            <AutocompleteInput
              ref={input}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              aria-label={route ? "Para: para onde você vai" : "Buscar linha, estação ou destino"}
              placeholder={route ? "Para onde?" : "Linha, estação ou destino"}
              className="search-bar-input"
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                const id = keyboardHighlight.current;
                const target = (id ? index.byId(id) : null) ?? results[0];
                if (!target) return;
                event.preventDefault();
                pick(target);
              }}
            />
            {showsPick ? (
              <Button
                variant="secondary"
                iconOnly
                className="search-bar-go"
                aria-label="Limpar busca"
                onClick={clear}
              >
                <CloseIcon aria-hidden="true" />
              </Button>
            ) : (
              <Button
                variant={query.trim() ? "primary" : "secondary"}
                iconOnly
                className="search-bar-go"
                aria-label="Buscar"
                onClick={() => {
                  if (query.trim() && results[0]) pick(results[0]);
                  else input.current?.focus();
                }}
              >
                <ArrowUpIcon aria-hidden="true" />
              </Button>
            )}
          </div>
          <AutocompleteContent
            side="top"
            align="center"
            sideOffset={8}
            collisionPadding={8}
            anchor={bar}
            className="search-suggestions material"
          >
            <AutocompleteEmpty>
              Nada encontrado. Tente uma linha, uma estação ou um bairro.
            </AutocompleteEmpty>
            <AutocompleteList>
              {results.map((result) => {
                const count = countLabel(result);
                return (
                  <AutocompleteItem
                    key={result.id}
                    value={result.id}
                    label={result.title}
                    className="search-option"
                  >
                    <span
                      className="search-tag"
                      data-kind={result.kind}
                      data-mode={result.mode ?? undefined}
                    >
                      {kindTag(result)}
                    </span>
                    <span className="search-option-text">
                      <span className="search-option-title">{result.title}</span>
                      <span className="search-option-subtitle">{result.subtitle}</span>
                    </span>
                    {count ? <span className="search-option-count">{count}</span> : null}
                  </AutocompleteItem>
                );
              })}
            </AutocompleteList>
          </AutocompleteContent>
        </Autocomplete>
      </div>
    </div>
  );
}

function SearchIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      {...props}
    >
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </svg>
  );
}

function ArrowUpIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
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
