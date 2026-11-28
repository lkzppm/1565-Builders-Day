"use client";

import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@ui-sdk/react/autocomplete";
import { type SVGProps, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { LocationState, Place } from "@/lib/cidadao/types";
import type { SearchIndex, SearchResult } from "@/lib/search";
import {
  ADDRESS_NONE,
  AddressCredit,
  AddressRows,
  addressValue,
  isAddressValue,
  placeOfAddress,
  splitRoom,
  useAddressSearch,
} from "./address-search";
import { focusCenter, kindTag } from "./search-state";

/*
 * The two fields of "Ir" (spec/07-celular.md). "Para" is the search bar itself (citizen-search.tsx,
 * with its "Para" label in route mode); "De" is the origin bar here, stacked right above it, and
 * the swap button sits between the two.
 */

const GPS = "__gps";
const MAP = "__map";

/** Places a person can be at or go to: neighborhoods, landmarks and stations, not lines. */
export function placeResults(index: SearchIndex, query: string, limit = 5): SearchResult[] {
  return index
    .search(query, limit * 3)
    .filter((result) => result.kind === "lugar" || result.kind === "estacao")
    .slice(0, limit);
}

export function placeOf(result: SearchResult): Place {
  const center = focusCenter(result.focus);
  return {
    lng: center.lng,
    lat: center.lat,
    label: result.title,
    source: "typed",
    at: Math.round(Date.now() / 1000),
  };
}

/** Why there is no origin yet, in one line; null when there is one or nothing went wrong. */
export function originProblem(location: LocationState, imprecise: boolean): string | null {
  if (location.state === "asking") return "Procurando você…";
  if (imprecise && location.state !== "live") {
    return "Localização imprecisa. Escreva de onde você sai ou escolha no mapa.";
  }
  if (location.state === "outside") return "Você parece estar fora do Rio. Escreva de onde sai.";
  if (location.state === "denied" || location.state === "unavailable") {
    return "Sem acesso à localização. Escreva de onde você sai ou escolha no mapa.";
  }
  return null;
}

/** The fixed first row's second line: what the location is doing now. */
function gpsHint(location: LocationState, imprecise: boolean): string {
  switch (location.state) {
    case "live":
      return "Ligada · não sai do aparelho";
    case "asking":
      return "Procurando…";
    case "denied":
      return "Sem permissão no navegador";
    case "outside":
      return "Fora do Rio";
    case "unavailable":
      return imprecise ? "Imprecisa" : "Indisponível";
    default:
      return "Pede permissão ao navegador";
  }
}

type OriginBarProps = {
  /** False in "Linhas e veículos": the bar stays mounted, hidden and out of reach. */
  active: boolean;
  index: SearchIndex;
  from: Place | null;
  location: LocationState;
  imprecise: boolean;
  /** How many rows fit above the bar (the search's cap): the two fixed rows count. */
  limit: number;
  /** Bumped by the screen to move focus here (a destination picked with no origin yet). */
  focusRequest: number;
  onFrom: (place: Place) => void;
  onUseLocation: () => void;
  onPickOnMap: () => void;
  /** Drop an origin typed or marked by hand. */
  onClear: () => void;
  /** Where the suggestions open: above the bar (the default), or under it on a phone. */
  side?: "top" | "bottom";
  /** The bar took focus. */
  onEngage?: () => void;
};

/** "De": the origin bar, with the search bar's look, over the places the index knows. */
export function OriginBar({
  active,
  index,
  from,
  location,
  imprecise,
  limit,
  focusRequest,
  onFrom,
  onUseLocation,
  onPickOnMap,
  onClear,
  side = "top",
  onEngage,
}: OriginBarProps) {
  const [query, setQuery] = useState(from?.label ?? "");
  const [open, setOpen] = useState(false);
  if (open && !active) setOpen(false);
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // The field shows the origin whenever it changes from outside (GPS, the map, the swap).
  const [shown, setShown] = useState(from);
  if (from !== shown) {
    setShown(from);
    setQuery(from?.label ?? "");
  }
  // The origin's own label is not a query: the list then starts from the suggestions.
  const typed = query === (from?.label ?? "") ? "" : query;
  const address = useAddressSearch(typed);
  // The two fixed rows count against the cap; places and addresses share the rest.
  const available = Math.max(1, limit - 2);
  const places = useMemo(() => placeResults(index, typed, available), [index, typed, available]);
  const split = splitRoom(available, places.length, address.rows.length);
  const results = places.slice(0, split.index);

  // Only a highlight the keyboard moved counts for Enter: otherwise Enter on typed text takes the
  // first place, not the fixed "Minha localização" row the list starts with.
  const keyboardHighlight = useRef<string | null>(null);

  useEffect(() => {
    if (focusRequest > 0) input.current?.focus();
  }, [focusRequest]);

  function choose(value: string) {
    setOpen(false);
    if (value === GPS) return onUseLocation();
    if (value === MAP || value === ADDRESS_NONE) return onPickOnMap();
    const lugar = isAddressValue(value) ? address.byValue(value) : null;
    if (lugar) return onFrom(placeOfAddress(lugar));
    const result = index.byId(value);
    if (result) onFrom(placeOf(result));
  }

  return (
    <Autocomplete
      value={query}
      onValueChange={(next, details) => {
        if (details.item) return choose(details.item.value);
        setQuery(next);
      }}
      open={open}
      onOpenChange={setOpen}
      onHighlight={(value, details) => {
        keyboardHighlight.current = value && details.event instanceof KeyboardEvent ? value : null;
      }}
      filter={false}
      autoHighlight
      openOnFocus
      modal={false}
    >
      <div className="search-bar trip-bar material" ref={setBar} inert={!active}>
        <span className="trip-bar-key" aria-hidden="true">
          De
        </span>
        <AutocompleteInput
          ref={input}
          type="search"
          enterKeyHint="go"
          autoComplete="off"
          aria-label="De: de onde você sai"
          placeholder="De onde você sai?"
          className="search-bar-input"
          data-source={from?.source}
          onFocus={(event) => {
            event.currentTarget.select();
            onEngage?.();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            const first = address.rows[0];
            const target =
              keyboardHighlight.current ??
              (typed ? (results[0]?.id ?? (first ? addressValue(first) : null)) : null);
            if (target) {
              event.preventDefault();
              choose(target);
            } else if (typed && address.offered) {
              // Nothing at all: one more try, with the slower last-resort source allowed.
              event.preventDefault();
              address.confirm();
              setOpen(true);
            }
          }}
        />
        {from && from.source !== "gps" ? (
          <Button
            variant="secondary"
            iconOnly
            className="search-bar-go"
            aria-label="Limpar origem"
            onClick={() => {
              onClear();
              input.current?.focus();
            }}
          >
            <CloseIcon aria-hidden="true" />
          </Button>
        ) : (
          <Button
            variant="secondary"
            iconOnly
            className="search-bar-go"
            aria-label="Usar minha localização"
            data-live={from?.source === "gps" || undefined}
            onClick={onUseLocation}
          >
            <LocateIcon aria-hidden="true" />
          </Button>
        )}
      </div>
      <AutocompleteContent
        side={side}
        align="center"
        sideOffset={8}
        collisionPadding={8}
        anchor={bar}
        className="search-suggestions material"
      >
        <AutocompleteList>
          <AutocompleteItem value={GPS} label="Minha localização" className="search-option">
            <span
              className="search-tag trip-fixed-tag"
              data-live={location.state === "live" || undefined}
            >
              <LocateIcon aria-hidden="true" />
            </span>
            <span className="search-option-text">
              <span className="search-option-title">Minha localização</span>
              <span className="search-option-subtitle">{gpsHint(location, imprecise)}</span>
            </span>
          </AutocompleteItem>
          <AutocompleteItem value={MAP} label="Escolher no mapa" className="search-option">
            <span className="search-tag trip-fixed-tag">
              <PinIcon aria-hidden="true" />
            </span>
            <span className="search-option-text">
              <span className="search-option-title">Escolher no mapa</span>
              <span className="search-option-subtitle">Toque no lugar de onde você sai</span>
            </span>
          </AutocompleteItem>
          {results.map((result) => (
            <AutocompleteItem
              key={result.id}
              value={result.id}
              label={result.title}
              className="search-option"
            >
              <span className="search-tag" data-kind={result.kind}>
                {kindTag(result)}
              </span>
              <span className="search-option-text">
                <span className="search-option-title">{result.title}</span>
                <span className="search-option-subtitle">{result.subtitle}</span>
              </span>
            </AutocompleteItem>
          ))}
          <AddressRows search={address} max={split.address} />
        </AutocompleteList>
        <AddressCredit search={address} />
      </AutocompleteContent>
    </Autocomplete>
  );
}

/** Between the two bars, at the right edge. */
export function SwapButton({
  active,
  disabled,
  onSwap,
}: {
  /** False in "Linhas e veículos": hidden with the origin bar. */
  active: boolean;
  disabled: boolean;
  onSwap: () => void;
}) {
  // Half a turn per press, always the same way round: the arrows trade places like the bars do.
  const [turns, setTurns] = useState(0);
  return (
    <Button
      variant="secondary"
      iconOnly
      className="trip-swap"
      aria-label="Inverter origem e destino"
      disabled={disabled}
      inert={!active}
      onClick={() => {
        setTurns((n) => n + 1);
        onSwap();
      }}
    >
      <SwapIcon aria-hidden="true" style={{ rotate: `${turns * 180}deg` }} />
    </Button>
  );
}

const stroke = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function LocateIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" {...stroke} {...props}>
      <circle cx="12" cy="12" r="6.5" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </svg>
  );
}

export function PinIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" {...stroke} {...props}>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.25" />
    </svg>
  );
}

export function RouteIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" {...stroke} {...props}>
      <circle cx="6" cy="18" r="2.25" />
      <circle cx="18" cy="6" r="2.25" />
      <path d="M8.25 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.75" />
    </svg>
  );
}

function SwapIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" {...stroke} {...props}>
      <path d="M8 4v16M4 8l4-4 4 4M16 20V4M12 16l4 4 4-4" />
    </svg>
  );
}

function CloseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg aria-hidden="true" {...stroke} strokeWidth={2.2} {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}
