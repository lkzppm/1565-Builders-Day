"use client";

import {
  Autocomplete,
  AutocompleteContent,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
} from "@ui-sdk/react/autocomplete";
import { type SVGProps, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import type { SearchIndex, SearchResult } from "@/lib/search";
import { type Follow, SearchResultCard } from "./search-result-card";
import { kindTag } from "./search-state";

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
  onPick: (result: SearchResult) => void;
  onClear: () => void;
};

/** The floating search at the bottom of the Civil screen: a chat-like bar, its result card above. */
export function CitizenSearch({ index, picked, follow, onPick, onClear }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  // State, not a ref: the suggestions are positioned against the bar once it exists.
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // A pick made elsewhere (the vehicle panel's "Ver a linha") shows its title in the bar too.
  const [shownId, setShownId] = useState<string | null>(null);
  if ((picked?.id ?? null) !== shownId) {
    setShownId(picked?.id ?? null);
    if (picked) setQuery(picked.title);
  }
  // Only a highlight the keyboard moved counts for Enter; otherwise Enter takes the first result.
  const keyboardHighlight = useRef<string | null>(null);
  const limit = useSyncExternalStore(subscribeShort, isShort, () => false) ? 4 : 6;
  const results = useMemo(() => index.search(query, limit), [index, query, limit]);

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
  const showsPick = picked !== null && query === picked.title;

  return (
    <div className="citizen-search">
      {picked ? (
        <SearchResultCard
          key={picked.id}
          result={picked}
          index={index}
          follow={follow}
          onPick={pick}
        />
      ) : null}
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
          <SearchIcon className="search-bar-icon" aria-hidden="true" />
          <AutocompleteInput
            ref={input}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Buscar linha, estação ou destino"
            placeholder="Linha, estação ou destino"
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
