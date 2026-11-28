"use client";

import { AutocompleteItem } from "@ui-sdk/react/autocomplete";
import { type RefObject, useEffect, useRef, useState } from "react";
import { buscarEndereco, type Lugar } from "@/lib/cidadao/lugares";
import type { Place } from "@/lib/cidadao/types";
import { PinIcon } from "./trip-fields";

/*
 * Street addresses as the person types, through our own /api/lugares (Photon for search as you
 * type, the Prefeitura's locator for door numbers). A short pause between keys sends one request;
 * a new key cancels the one on its way. Enter on an empty list asks once more with the slower
 * last-resort source allowed.
 */

/** Typed text shorter than this is not looked up as an address. */
export const ADDRESS_MIN = 3;
const DEBOUNCE_MS = 250;
/** Only a search slower than this says so on screen: a fast one would just blink. */
const SLOW_MS = 600;
const ADDRESS_MAX = 5;

/** The item values the rows use, kept apart from the index's ids. */
export const ADDRESS_NONE = "__endereco:nada";
const ADDRESS_PREFIX = "__endereco:";

export const isAddressValue = (value: string) => value.startsWith(ADDRESS_PREFIX);
export const addressValue = (lugar: Lugar) => `${ADDRESS_PREFIX}${lugar.id}`;

export function placeOfAddress(lugar: Lugar): Place {
  return {
    lng: lugar.lng,
    lat: lugar.lat,
    label: lugar.titulo,
    source: "typed",
    at: Math.round(Date.now() / 1000),
  };
}

type Answer = { query: string; rows: Lugar[]; confirmed: boolean };

/** One request for `text`, cancelling the one before; its rows replace the shown ones on arrival. */
function startSearch(
  text: string,
  confirm: boolean,
  pending: RefObject<AbortController | null>,
  last: RefObject<Answer | null>,
  setAnswer: (answer: Answer) => void,
  setSlow: (slow: boolean) => void,
) {
  pending.current?.abort();
  const controller = new AbortController();
  pending.current = controller;
  const slowTimer = setTimeout(() => setSlow(true), SLOW_MS);
  const search = confirm
    ? buscarEndereco(text, controller.signal, { confirm: true })
    : buscarEndereco(text, controller.signal);
  search
    .then((found) => {
      if (controller.signal.aborted) return;
      const next = { query: text, rows: found.slice(0, ADDRESS_MAX), confirmed: confirm };
      last.current = next;
      setAnswer(next);
    })
    .catch(() => {
      if (controller.signal.aborted) return;
      // A failed search reads as nothing found; the person can still pick on the map.
      setAnswer({ query: text, rows: [], confirmed: confirm });
    })
    .finally(() => {
      clearTimeout(slowTimer);
      if (!controller.signal.aborted) setSlow(false);
    });
}

/**
 * The address rows for the typed text. The rows of the last answer stay on screen while the next
 * one loads, so the list does not blink between keys; the same text is never asked twice.
 */
export function useAddressSearch(text: string) {
  const query = text.trim();
  const offered = query.length >= ADDRESS_MIN;
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [slow, setSlow] = useState(false);
  // The last text asked and its rows: typing back to it, or a re-render, sends nothing.
  const last = useRef<Answer | null>(null);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!offered) {
      pending.current?.abort();
      setSlow(false);
      return;
    }
    if (last.current?.query === query) {
      setAnswer(last.current);
      return;
    }
    const timer = setTimeout(
      () => startSearch(query, false, pending, last, setAnswer, setSlow),
      DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [query, offered]);

  useEffect(() => () => pending.current?.abort(), []);

  const rows = offered && answer ? answer.rows : [];
  return {
    offered,
    rows,
    /** A search has been running for a while. */
    slow: offered && slow,
    /** Enter found nothing even with the last-resort source: say so, offer the map. */
    none: offered && answer?.query === query && answer.confirmed && answer.rows.length === 0,
    /** Enter on an empty list: one more try, with the slower source allowed. */
    confirm() {
      if (offered) startSearch(query, true, pending, last, setAnswer, setSlow);
    },
    byValue(value: string): Lugar | null {
      return rows.find((lugar) => addressValue(lugar) === value) ?? null;
    },
  };
}

export type AddressSearch = ReturnType<typeof useAddressSearch>;

/** How many index rows and address rows fit in `room` rows, so the list never scrolls. */
export function splitRoom(room: number, indexCount: number, addressCount: number) {
  const index = Math.min(indexCount, addressCount > 0 ? Math.min(3, room - 1) : room);
  return { index: Math.max(0, index), address: Math.max(0, Math.min(addressCount, room - index)) };
}

/** The address rows at the end of a bar's suggestions. */
export function AddressRows({ search, max }: { search: AddressSearch; max: number }) {
  if (search.none) {
    return (
      <AutocompleteItem value={ADDRESS_NONE} label="Escolher no mapa" className="search-option">
        <span className="search-tag trip-fixed-tag">
          <PinIcon aria-hidden="true" />
        </span>
        <span className="search-option-text">
          <span className="search-option-title">Não achei esse endereço.</span>
          <span className="search-option-subtitle">Escolha no mapa.</span>
        </span>
      </AutocompleteItem>
    );
  }
  return search.rows.slice(0, max).map((lugar) => (
    <AutocompleteItem
      key={lugar.id}
      value={addressValue(lugar)}
      label={lugar.titulo}
      className="search-option"
    >
      <span className="search-tag" data-kind="endereco">
        Endereço
      </span>
      <span className="search-option-text">
        <span className="search-option-title">{lugar.titulo}</span>
        <span className="search-option-subtitle">{lugar.subtitulo}</span>
      </span>
    </AutocompleteItem>
  ));
}

/** Under the address rows: the sources, or that a slow search is still running. */
export function AddressCredit({ search }: { search: AddressSearch }) {
  if (search.slow) return <p className="search-credit">Buscando endereços…</p>;
  if (search.rows.length === 0 && !search.none) return null;
  return (
    <p className="search-credit">Endereços: Prefeitura do Rio (SIURB) e OpenStreetMap (Photon)</p>
  );
}
