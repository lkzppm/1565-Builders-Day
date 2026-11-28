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
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { AnimatePresence, animate, useReducedMotion } from "motion/react";
import {
  type ReactNode,
  type SVGProps,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { Button } from "@/components/ui/button";
import { BusIcon } from "@/components/ui/icons";
import type { Lugar } from "@/lib/cidadao/lugares";
import type { SearchIndex, SearchResult } from "@/lib/search";
import {
  ADDRESS_NONE,
  AddressCredit,
  AddressRows,
  addressValue,
  isAddressValue,
  splitRoom,
  useAddressSearch,
} from "./address-search";
import { EASE_OUT } from "./presence";
import { type Follow, SearchResultCard } from "./search-result-card";
import { kindTag } from "./search-state";
import { placeResults, RouteIcon } from "./trip-fields";
import { useVisibleHeight } from "./use-screen";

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

/** A vehicle of the current reading found by its number. */
export type VehicleHit = { id: string; line: string | null; lineName: string | null };

const VEHICLE = "veiculo:";
const VEHICLE_ROWS = 3;

/** "Linhas e veículos" looks for lines only: a place is somewhere to go, and that is "Rotas". */
function lineResults(index: SearchIndex, query: string, limit: number): SearchResult[] {
  return index
    .search(query, limit * 6)
    .filter((result) => result.kind === "linha" || result.kind === "metro")
    .slice(0, limit);
}

type Props = {
  index: SearchIndex;
  /** The picked result, refreshed from the current reading. */
  picked: SearchResult | null;
  follow: Follow;
  /** "Como chegar" on a picked place. */
  onRoute?: () => void;
  /** Which mode is on: "Rotas" (origin and destination) or "Linhas e veículos". */
  routing: boolean;
  onRouting: (routing: boolean) => void;
  /**
   * The origin bar, stacked above this one in route mode (built with the same cap on suggestions),
   * and the swap button between them. Both stay mounted and are only hidden in the other mode, so
   * changing modes moves nothing but opacity and transform. In route mode this bar is "Para".
   */
  route: {
    originBar: (limit: number) => ReactNode;
    swap: ReactNode;
    /** Counts swaps: on each one the two bars trade places on screen. */
    swaps: number;
    /** The destination's label when it is not the picked result (after a swap). */
    destinationLabel: string | null;
  };
  /** Vehicles of the current reading whose number matches what is typed. */
  findVehicles: (query: string, max: number) => VehicleHit[];
  onPickVehicle: (id: string) => void;
  /** Show the picked result's own card (a line, or a place outside route mode). */
  showResult: boolean;
  /** The screen's card above the bars when there is no result card (trip options, nearby). */
  card?: ReactNode;
  /** An address found through the confirmed search. */
  onPickAddress: (lugar: Lugar) => void;
  /** "Não achei esse endereço. Escolha no mapa." */
  onPickOnMap: () => void;
  onPick: (result: SearchResult) => void;
  onClear: () => void;
  /**
   * Where the bars sit. "bottom" (the default): at the foot of the map, cards above them and
   * suggestions opening upward. "top": the phone, under the header, with suggestions opening
   * downward and no card of their own, because the bottom sheet shows what a card would.
   */
  placement?: "top" | "bottom";
  /** A bar took focus: on a phone the sheet folds, so the keyboard does not cover the list. */
  onEngage?: () => void;
};

/**
 * How many suggestions fit beside the bar without scrolling. The visible height, not only a media
 * query: a phone's keyboard shrinks what is visible but not the layout viewport.
 */
export function suggestionLimit(short: boolean, visibleHeight: number): number {
  if (visibleHeight > 0 && visibleHeight < 440) return 3;
  return short || (visibleHeight > 0 && visibleHeight < 560) ? 4 : 6;
}

/** The floating search at the bottom of the Civil screen: a chat-like bar, its result card above. */
export function CitizenSearch({
  index,
  picked,
  follow,
  onRoute,
  routing,
  onRouting,
  route,
  findVehicles,
  onPickVehicle,
  showResult,
  card,
  onPickAddress,
  onPickOnMap,
  onPick,
  onClear,
  placement = "bottom",
  onEngage,
}: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  // State, not a ref: the suggestions are positioned against the bar once it exists.
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // A pick made elsewhere (the vehicle panel's "Ver a linha", a swap) shows in the bar too.
  const shownLabel = route.destinationLabel ?? picked?.title ?? null;
  const shownKey = `${picked?.id ?? ""}|${shownLabel ?? ""}`;
  const [shown, setShown] = useState("|");
  if (shownKey !== shown) {
    setShown(shownKey);
    if (shownLabel) setQuery(shownLabel);
    // A pick taken away elsewhere (route mode closed) leaves no title behind in the bar.
    else if (query === shown.slice(shown.indexOf("|") + 1)) setQuery("");
  }
  // Only a highlight the keyboard moved counts for Enter; otherwise Enter takes the first result.
  const keyboardHighlight = useRef<string | null>(null);
  const limit = suggestionLimit(
    useSyncExternalStore(subscribeShort, isShort, () => false),
    useVisibleHeight(),
  );
  const top = placement === "top";
  // What is shown is not a query: nothing is looked up for the picked result's own title.
  const typed = shownLabel !== null && query === shownLabel ? "" : query.trim();
  // Addresses are places: only "Rotas" asks for them.
  const address = useAddressSearch(routing ? typed : "");
  // In route mode both bars look for places only: a line is not somewhere to go.
  const found = useMemo(
    () => (routing ? placeResults(index, query, limit) : lineResults(index, query, limit)),
    [index, query, limit, routing],
  );
  const vehicleHits = useMemo(
    () => (!routing && typed.length >= 3 ? findVehicles(typed, VEHICLE_ROWS) : []),
    [routing, typed, findVehicles],
  );
  // Lines, vehicles and addresses share the cap, so the list never scrolls.
  const split = splitRoom(limit - vehicleHits.length, found.length, address.rows.length);
  const results = found.slice(0, split.index);

  function pick(result: SearchResult) {
    setQuery(result.title);
    setOpen(false);
    onPick(result);
  }

  // A swap: each bar starts where the other one was and glides home, so the eye follows "De"
  // becoming "Para". Transform only; reduced motion gets a plain fade of the two texts.
  const bars = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const swaps = route.swaps;
  const lastSwaps = useRef(swaps);
  useEffect(() => {
    if (swaps === lastSwaps.current) return;
    lastSwaps.current = swaps;
    const origin = bars.current?.querySelector<HTMLElement>(".trip-bar");
    const destination = bar;
    if (!origin || !destination) return;
    if (reduceMotion) {
      for (const el of [origin, destination]) {
        animate(el.querySelectorAll("input"), { opacity: [0, 1] }, { duration: 0.18 });
      }
      return;
    }
    const distance = destination.getBoundingClientRect().top - origin.getBoundingClientRect().top;
    const glide = { duration: 0.34, ease: EASE_OUT };
    animate(origin, { y: [distance, 0] }, glide);
    animate(destination, { y: [-distance, 0] }, glide);
  }, [swaps, bar, reduceMotion]);

  /** Enter with no row highlighted: the first row, or one more try when the list is empty. */
  function enter() {
    if (results[0]) return pick(results[0]);
    if (vehicleHits[0]) return chooseVehicle(vehicleHits[0].id);
    const first = address.rows[0];
    if (first) return chooseAddress(addressValue(first));
    if (address.offered) {
      address.confirm();
      setOpen(true);
    }
  }

  function chooseAddress(value: string) {
    setOpen(false);
    if (value === ADDRESS_NONE) return onPickOnMap();
    const lugar = address.byValue(value);
    if (!lugar) return;
    setQuery(lugar.titulo);
    onPickAddress(lugar);
  }

  function chooseVehicle(id: string) {
    setOpen(false);
    setQuery("");
    onPickVehicle(id);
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
    <div
      className="citizen-search"
      data-placement={placement}
      data-map-pad={placement}
      data-route={routing || undefined}
    >
      {/* What sits over the bars. In route mode it rises by one bar, clear of the origin bar. On
          a phone it is only the mode switch, at the top, and it stays where it is. */}
      <div className="search-above" data-map-pad={top ? undefined : "bottom"}>
        {/* One card at a time: the leaving one fades out before the next one comes in. */}
        <AnimatePresence mode="wait" initial={false}>
          {top ? null : picked && showResult ? (
            <SearchResultCard
              key={`resultado:${picked.id}`}
              result={picked}
              index={index}
              follow={follow}
              onRoute={onRoute}
              onPick={pick}
            />
          ) : (
            card
          )}
        </AnimatePresence>
        <SegmentedControl
          className="mode-switch material"
          aria-label="O que buscar"
          value={routing ? "rotas" : "linhas"}
          onValueChange={(next) => next !== null && onRouting(next === "rotas")}
        >
          <SegmentedControlIndicator />
          <SegmentedControlItem value="rotas">
            <RouteIcon aria-hidden="true" />
            Rotas
          </SegmentedControlItem>
          <SegmentedControlItem value="linhas">
            <BusIcon aria-hidden="true" />
            Linhas e veículos
          </SegmentedControlItem>
        </SegmentedControl>
      </div>
      <div className="search-bars" data-route={routing || undefined} ref={bars}>
        {route.originBar(limit)}
        {route.swap}
        <Autocomplete
          value={query}
          onValueChange={(next, details) => {
            const value = details.item?.value;
            if (value?.startsWith(VEHICLE)) return chooseVehicle(value.slice(VEHICLE.length));
            if (value && isAddressValue(value)) return chooseAddress(value);
            const chosen = value ? index.byId(value) : null;
            if (chosen) return pick(chosen);
            setQuery(next);
          }}
          open={open}
          onOpenChange={setOpen}
          onSubmit={(_, details) => {
            details.event?.preventDefault();
            enter();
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
          <div
            className="search-bar material"
            ref={setBar}
            // On a phone this bar is the lowest thing over the top of the map (in "Rotas" it sits
            // one bar down, moved by a transform the container's box does not show).
            data-map-pad={top ? "top" : undefined}
          >
            {/* Both faces stay mounted and cross-fade; the input after them never remounts. */}
            <span className="search-bar-lead">
              <span className="trip-bar-key" aria-hidden="true" data-shown={routing || undefined}>
                Para
              </span>
              <SearchIcon
                className="search-bar-icon"
                aria-hidden="true"
                data-shown={!routing || undefined}
              />
            </span>
            <AutocompleteInput
              ref={input}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              aria-label={routing ? "Para: para onde você vai" : "Buscar linha ou veículo"}
              placeholder={routing ? "Para onde?" : "Linha ou veículo, ex.: 474"}
              className="search-bar-input"
              onFocus={onEngage}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                const id = keyboardHighlight.current;
                if (id?.startsWith(VEHICLE)) {
                  event.preventDefault();
                  return chooseVehicle(id.slice(VEHICLE.length));
                }
                if (id && isAddressValue(id)) {
                  event.preventDefault();
                  return chooseAddress(id);
                }
                const target = id ? index.byId(id) : null;
                event.preventDefault();
                if (target) pick(target);
                else enter();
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
                data-action="buscar"
                aria-label="Buscar"
                onClick={() => {
                  if (query.trim() && (results[0] || vehicleHits[0])) enter();
                  else input.current?.focus();
                }}
              >
                <ArrowUpIcon aria-hidden="true" />
              </Button>
            )}
          </div>
          <AutocompleteContent
            side={top ? "bottom" : "top"}
            align="center"
            sideOffset={8}
            collisionPadding={8}
            anchor={bar}
            className="search-suggestions material"
          >
            <AutocompleteEmpty>
              {routing
                ? "Nada encontrado. Tente um bairro, uma estação ou rua e número."
                : "Nada encontrado. Tente o número de uma linha ou de um veículo."}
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
              {vehicleHits.map((hit) => (
                <AutocompleteItem
                  key={hit.id}
                  value={`${VEHICLE}${hit.id}`}
                  label={hit.id}
                  className="search-option"
                >
                  <span className="search-tag" data-kind="veiculo">
                    Veículo
                  </span>
                  <span className="search-option-text">
                    <span className="search-option-title">{hit.id}</span>
                    <span className="search-option-subtitle">
                      {hit.line ? `Linha ${hit.line}` : "Sem linha informada"}
                      {hit.lineName ? ` · ${hit.lineName}` : ""}
                    </span>
                  </span>
                </AutocompleteItem>
              ))}
              <AddressRows search={address} max={split.address} />
            </AutocompleteList>
            <AddressCredit search={address} />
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
