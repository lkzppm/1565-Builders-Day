"use client";

import { AutocompleteItem } from "@ui-sdk/react/autocomplete";
import { useEffect, useRef, useState } from "react";
import { buscarEndereco, type Lugar } from "@/lib/cidadao/lugares";
import type { Place } from "@/lib/cidadao/types";
import { PinIcon } from "./trip-fields";

/*
 * Street addresses, through our own /api/lugares (the Prefeitura's SIURB locator first,
 * OpenStreetMap's Nominatim as a fallback). Nominatim's policy forbids a request per keystroke, so a
 * search runs only when the person confirms it: the last row of the suggestions, or Enter when
 * nothing the app knows matches.
 */

/** Typed text shorter than this is a place name in the making, not an address. */
export const ADDRESS_MIN = 4;
const ADDRESS_MAX = 5;

/** The item values the rows use, kept apart from the index's ids. */
export const ADDRESS_SEARCH = "__endereco:buscar";
export const ADDRESS_NONE = "__endereco:nada";
const ADDRESS_PREFIX = "__endereco:";

export const isAddressValue = (value: string) => value.startsWith(ADDRESS_PREFIX);

type AddressState = {
  query: string;
  status: "idle" | "loading" | "done" | "none";
  results: Lugar[];
};

export function placeOfAddress(lugar: Lugar): Place {
  return {
    lng: lugar.lng,
    lat: lugar.lat,
    label: lugar.titulo,
    source: "typed",
    at: Math.round(Date.now() / 1000),
  };
}

/** One confirmed search at a time, for the text it was asked for; a new text cancels it. */
export function useAddressSearch(text: string) {
  const query = text.trim();
  const [state, setState] = useState<AddressState>({ query: "", status: "idle", results: [] });
  const pending = useRef<AbortController | null>(null);

  useEffect(() => () => pending.current?.abort(), []);

  const current: AddressState =
    state.query === query ? state : { query, status: "idle", results: [] };

  function run() {
    if (query.length < ADDRESS_MIN || current.status === "loading") return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setState({ query, status: "loading", results: [] });
    buscarEndereco(query, controller.signal)
      .then((found) => {
        if (controller.signal.aborted) return;
        const results = found.slice(0, ADDRESS_MAX);
        setState({ query, status: results.length > 0 ? "done" : "none", results });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ query, status: "none", results: [] });
      });
  }

  return {
    state: current,
    offered: query.length >= ADDRESS_MIN,
    run,
    /** The text changed: an answer for the old one is no use. */
    cancel() {
      pending.current?.abort();
    },
    /** The address an item value names, if it is one of the results. */
    byValue(value: string): Lugar | null {
      return current.results.find((lugar) => `${ADDRESS_PREFIX}${lugar.id}` === value) ?? null;
    },
  };
}

export type AddressSearch = ReturnType<typeof useAddressSearch>;

/** The address rows at the end of a bar's suggestions. */
export function AddressRows({ search }: { search: AddressSearch }) {
  const { state } = search;
  if (!search.offered) return null;
  if (state.status === "done") {
    return state.results.map((lugar) => (
      <AutocompleteItem
        key={lugar.id}
        value={`${ADDRESS_PREFIX}${lugar.id}`}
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
  if (state.status === "none") {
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
  const loading = state.status === "loading";
  return (
    <AutocompleteItem
      value={ADDRESS_SEARCH}
      label={loading ? "Buscando…" : `Buscar endereço “${state.query}”`}
      className="search-option"
      aria-busy={loading || undefined}
    >
      <span className="search-tag trip-fixed-tag">
        <PinIcon aria-hidden="true" />
      </span>
      <span className="search-option-text">
        <span className="search-option-title">
          {loading ? "Buscando…" : `Buscar endereço “${state.query}”`}
        </span>
        <span className="search-option-subtitle">Rua e número, no Rio</span>
      </span>
    </AutocompleteItem>
  );
}

/** Under the address rows, while they show. */
export function AddressCredit({ search }: { search: AddressSearch }) {
  const status = search.state.status;
  if (!search.offered || (status !== "done" && status !== "none")) return null;
  return <p className="search-credit">Endereços: Prefeitura do Rio (SIURB) e OpenStreetMap</p>;
}
