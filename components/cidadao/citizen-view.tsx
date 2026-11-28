"use client";

import { AnimatePresence } from "motion/react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { MapLegend } from "@/components/map/map-legend";
import { TrafficMap } from "@/components/map/traffic-map";
import { type TrafficSource, useTraffic } from "@/components/map/use-traffic";
import { VehicleFacts, VehiclePanel } from "@/components/map/vehicle-panel";
import type { Lugar } from "@/lib/cidadao/lugares";
import { nearby } from "@/lib/cidadao/nearby";
import { planLight } from "@/lib/cidadao/plan";
import type { Opcao, Perna, Place } from "@/lib/cidadao/types";
import { buildSearchIndex, type SearchResult } from "@/lib/search";
import { type BusLinePath, loadBusLines } from "@/lib/traffic/bus-lines";
import { nearestPlace } from "@/lib/traffic/places";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import type { MapFocus } from "@/lib/traffic/view";
import { placeOfAddress } from "./address-search";
import { CitizenSearch } from "./citizen-search";
import { CitizenSheet, PEEK_REM, type SheetSnap } from "./citizen-sheet";
import { LocateControl, PickHint } from "./locate-control";
import { MapSettings } from "./map-settings";
import { NearbyList } from "./nearby-list";
import { Refresh } from "./presence";
import { NearbyCard, type Placement, RouteCard } from "./route-card";
import { honestyText, optionId } from "./route-format";
import { SearchResultCard } from "./search-result-card";
import { focusCenter, initialSearchState, searchReducer } from "./search-state";
import { SheetWelcome } from "./sheet-welcome";
import { SimulationMode, SourceSwitch } from "./simulation-mode";
import { OriginBar, originProblem, SwapButton } from "./trip-fields";
import { TripOptions } from "./trip-options";
import { insideRio, useLocation, useSettledPlace } from "./use-location";
import { breaksTimeline, useMapReading } from "./use-map-reading";
import { usePhone, useScreenUnits } from "./use-screen";

const NEARBY_LIMIT = 6;

// From 64rem the trip options leave the bottom stack for a panel at the left, clear of the route.
const WIDE = "(min-width: 64rem)";
const subscribeWide = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const isWide = () => window.matchMedia(WIDE).matches;

type LngLatPoint = [number, number];

function boundsOf(points: LngLatPoint[]): MapFocus | null {
  if (points.length === 0) return null;
  const lngs = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return {
    kind: "bounds",
    west: Math.min(...lngs),
    east: Math.max(...lngs),
    south: Math.min(...lats),
    north: Math.max(...lats),
  };
}

/** The camera's frame for a whole trip: every drawn point, and both ends. */
function tripBounds(from: Place, to: Place, opcao: Opcao | null): MapFocus {
  const points: LngLatPoint[] = [
    [from.lng, from.lat],
    [to.lng, to.lat],
  ];
  for (const perna of opcao?.pernas ?? []) points.push(...(perna.tracado ?? []));
  return boundsOf(points) as MapFocus;
}

// The address bar follows the mode, so a simulation can be shared as /mapa?sim=1 (Next.js syncs
// native history calls with its router).
function simInUrl(on: boolean) {
  const url = new URL(window.location.href);
  if (on) url.searchParams.set("sim", "1");
  else url.searchParams.delete("sim");
  window.history.replaceState(null, "", url);
}

/** What a place is to the sheet: the GPS as one place however far it walks, anything else by where it is. */
const placeKey = (place: Place) => (place.source === "gps" ? "gps" : `${place.lng},${place.lat}`);

const isPlace = (result: SearchResult | null) =>
  result !== null && (result.kind === "lugar" || result.kind === "estacao");

/** For someone at a bus stop: from where they are to where they go, and what runs there now. */
export function CitizenView() {
  // "replay": a past Saturday of real SMTR GPS, replayed and labelled as a simulation.
  const [source, setSource] = useState<TrafficSource>("live");
  const [simError, setSimError] = useState<string | null>(null);
  const { snapshot, status } = useTraffic(source);
  const mapSnapshot = useMapReading(snapshot);
  // Route mode is the default: the two bars, "De" and "Para", are what the person sees first.
  const [state, dispatch] = useReducer(searchReducer, undefined, () => initialSearchState());
  // The vehicle the map rings and follows, and the vehicle card describes.
  const [selected, setSelected] = useState<string | null>(null);
  const [busLines, setBusLines] = useState<BusLinePath[] | null>(null);
  const wide = useSyncExternalStore(subscribeWide, isWide, () => false);
  // Below 60rem: the bars on top, and what a card or a panel would show in a bottom sheet.
  const phone = usePhone() === true;
  const { safeBottom, rem } = useScreenUnits();
  const [snap, setSnap] = useState<SheetSnap>("peek");
  // On a phone the faint network of every line is noise under the vehicles, and 69 thousand points
  // to draw on every frame: it starts off there (a picked line and a trip draw their own path) and
  // is one press away in the sheet's layers.
  const trimmed = useRef(false);
  useEffect(() => {
    if (!phone || trimmed.current) return;
    trimmed.current = true;
    dispatch({ type: "layers", layers: state.layers.filter((id) => id !== "trajetos") });
  }, [phone, state.layers]);

  // The reading before the current one: it gives each vehicle's real speed along its path.
  const [readings, setReadings] = useState<{
    current: TrafficSnapshot | null;
    previous: TrafficSnapshot | null;
  }>({ current: snapshot, previous: null });
  // A reading of the other source, or the replay's last frame before it loops, is no "before".
  const before =
    readings.current && snapshot && !breaksTimeline(readings.current, snapshot)
      ? readings.current
      : null;
  if (readings.current !== snapshot) setReadings({ current: snapshot, previous: before });
  const previous = readings.current === snapshot ? readings.previous : before;
  // Every estimate counts from the reading's own time, never from the clock during render.
  const now = snapshot?.fetchedAt ?? 0;

  const { location, imprecise, live, locate } = useLocation();
  // A place typed or marked on the map: it holds until changed or until "Minha localização".
  const [informed, setInformed] = useState<Place | null>(null);
  // A destination that is not the picked result: an address, a point on the map, a swap.
  const [toOverride, setToOverride] = useState<Place | null>(null);
  const [picking, setPicking] = useState<"from" | "to" | null>(null);
  const [pickOutside, setPickOutside] = useState(false);
  const [tripId, setTripId] = useState<string | null>(null);
  const [nearbyClosed, setNearbyClosed] = useState(false);
  const [originFocus, setOriginFocus] = useState(0);
  // Counts swaps: the two bars trade places on screen each time it changes.
  const [swaps, setSwaps] = useState(0);

  function chooseSource(next: TrafficSource) {
    setSimError(null);
    setSource(next);
    simInUrl(next === "replay");
  }

  // /mapa?sim=1 opens in the simulation. Read after mount: the server render (and hydration) has
  // no search params here, and useSearchParams would need a Suspense boundary.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("sim") === "1") setSource("replay");
  }, []);

  // The replay can't be played (not loaded, Supabase down): say so and go back to live.
  useEffect(() => {
    if (source !== "replay" || status.state !== "error") return;
    setSimError(status.message);
    setSource("live");
    simInUrl(false);
  }, [source, status]);

  useEffect(() => {
    let live = true;
    // The same cached promise the map loads; without it the index still has the live lines.
    loadBusLines()
      .then((paths) => live && setBusLines(paths))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!picking) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPicking(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picking]);

  const index = useMemo(() => buildSearchIndex({ snapshot, busLines }), [snapshot, busLines]);
  // Refreshed by id on every reading so the vehicle count follows; kept as picked if it drops out.
  const picked = state.picked ? (index.byId(state.picked.id) ?? state.picked) : null;
  const line = state.line;
  // The picked result's own card shows in the single-bar mode only: in route mode the bars hold
  // places, and the place picked in "Para" is the trip's destination.
  const showResult = picked !== null && !state.route;

  const from = useSettledPlace(informed ?? live);
  const pickedPlace = useMemo<Place | null>(() => {
    if (!state.picked || !isPlace(state.picked)) return null;
    const center = focusCenter(state.picked.focus);
    return { ...center, label: state.picked.title, source: "typed", at: 0 };
  }, [state.picked]);
  const to = state.route ? (toOverride ?? pickedPlace) : null;

  const data = useMemo(() => ({ snapshot, previous, busLines }), [snapshot, previous, busLines]);
  const plano = useMemo(
    () => (from && to && busLines ? planLight(from, to, now, data) : null),
    [from, to, now, data, busLines],
  );
  const opcoes = plano?.opcoes ?? [];
  const chosenIndex = Math.max(
    0,
    opcoes.findIndex((opcao: Opcao, i: number) => optionId(opcao, i) === tripId),
  );
  const trip = opcoes[chosenIndex] ?? null;
  // The planner counts from the reading's wall-clock time; in a simulation the arrival clock is
  // moved to the simulated one, so "chega às" agrees with the clock on the notice.
  const shift = snapshot?.simulated ? snapshot.simulated.at - snapshot.fetchedAt : 0;
  const shownPlano = useMemo(
    () =>
      plano && shift !== 0
        ? {
            ...plano,
            opcoes: plano.opcoes.map((opcao) => ({ ...opcao, chegada_s: opcao.chegada_s + shift })),
          }
        : plano,
    [plano, shift],
  );

  // Route mode only: it answers "what passes where I am", next to the bar that says where that is.
  const showNearby =
    state.route &&
    from !== null &&
    to === null &&
    !showResult &&
    // The phone's sheet is folded, never closed: its list has no cross to have been pressed.
    (!nearbyClosed || phone) &&
    busLines !== null;
  const chegadas = useMemo(
    () => (showNearby && from ? nearby(from, now, data).slice(0, NEARBY_LIMIT) : []),
    [showNearby, from, now, data],
  );

  // The camera frames the whole trip when the option or either end changes, not on every reading.
  const frameKey =
    from && to
      ? `${trip ? optionId(trip, chosenIndex) : "-"}|${from.lng},${from.lat}|${to.lng},${to.lat}`
      : null;
  const [framed, setFramed] = useState<string | null>(null);
  if (frameKey !== framed) {
    setFramed(frameKey);
    if (frameKey && from && to) dispatch({ type: "focus", focus: tripBounds(from, to, trip) });
  }

  const vehicles = useMemo(
    () =>
      (snapshot?.vehicles ?? [])
        .filter((vehicle) => line !== null && vehicle.line === line)
        .map((vehicle) => ({
          id: vehicle.id,
          speedKmh: vehicle.speedKmh,
          estimated: Boolean(vehicle.estimated),
          place: nearestPlace(vehicle.lng, vehicle.lat).name,
        }))
        // The feed's order changes between readings; the list should not jump around.
        .sort((a, b) => a.id.localeCompare(b.id)),
    [snapshot, line],
  );

  // "Linhas e veículos" finds a vehicle by the number painted on it.
  const findVehicles = useCallback(
    (query: string, max: number) => {
      const needle = query.toLowerCase();
      const hits = [];
      for (const vehicle of snapshot?.vehicles ?? []) {
        // From its first character: "474" is a line, not every vehicle with 474 in its number.
        if (vehicle.estimated || !vehicle.id.toLowerCase().startsWith(needle)) continue;
        hits.push({ id: vehicle.id, line: vehicle.line, lineName: vehicle.lineName });
        if (hits.length === max) break;
      }
      return hits;
    },
    [snapshot],
  );

  function pick(result: SearchResult, keepSelected = false) {
    if (!keepSelected) setSelected(null);
    setToOverride(null);
    setTripId(null);
    dispatch({ type: "pick", result });
    // A destination with no origin yet: the question that is left is "De".
    if (state.route && isPlace(result) && !from) setOriginFocus((n) => n + 1);
  }

  function setDestination(place: Place) {
    setSelected(null);
    setTripId(null);
    setToOverride(place);
    dispatch({ type: "clear" });
    dispatch({ type: "route", on: true });
    dispatch({ type: "focus", focus: { kind: "point", lng: place.lng, lat: place.lat, zoom: 15 } });
    if (!from) setOriginFocus((n) => n + 1);
  }

  async function locateMe() {
    const next = await locate();
    if (next.state !== "live") return next;
    // The GPS wins over a place informed by hand once the person asks for it.
    setInformed(null);
    if (toOverride?.source === "gps") setToOverride(next.place);
    return next;
  }

  function startPicking(target: "from" | "to") {
    setPickOutside(false);
    setPicking(target);
  }

  // "Rotas" on the mode switch, or "Como chegar" on a place: the two bars.
  function startRoute(focusOrigin = true) {
    if (state.picked && !isPlace(state.picked)) dispatch({ type: "clear" });
    setTripId(null);
    dispatch({ type: "route", on: true });
    if (focusOrigin && !from) setOriginFocus((n) => n + 1);
  }

  function closeRoute() {
    setToOverride(null);
    setPicking(null);
    setTripId(null);
    // Search mode opens clean. Left picked, the trip's destination would come back as a result
    // card in the middle of the screen while the origin bar is still leaving.
    dispatch({ type: "clear" });
    dispatch({ type: "route", on: false });
  }

  function swap() {
    if (!from || !to) return;
    // A GPS origin sent to "Para" comes back as the live position when swapped again.
    setInformed(
      to.source === "gps" ? null : { ...to, source: to.source === "map" ? "map" : "typed" },
    );
    setToOverride(from);
    setTripId(null);
    setSwaps((n) => n + 1);
  }

  function showOption(opcao: Opcao) {
    // A new object on every press, the chosen option included: the camera goes back to it.
    if (from && to) dispatch({ type: "focus", focus: tripBounds(from, to, opcao) });
  }

  function showLeg(perna: Perna) {
    const focus = boundsOf(perna.tracado ?? []);
    if (focus) dispatch({ type: "focus", focus });
  }

  const problem = state.route && !from ? originProblem(location, imprecise) : null;
  const placement: Placement = phone ? "sheet" : wide ? "side" : "stack";

  // What the sheet is showing, by kind and by what it is about, never by reading: it opens to
  // half when that changes (a pick, a trip, a vehicle), and folds to leave the map to a finger
  // that is marking a place.
  const showing = selected
    ? `veiculo:${selected}`
    : showResult && picked
      ? `resultado:${picked.id}`
      : from && to
        ? `caminho:${placeKey(from)}>${placeKey(to)}`
        : from
          ? `perto:${placeKey(from)}`
          : state.route
            ? // Nothing to list yet. A location that failed is its own case: the way out (marking
              // the map) is under the fold, so the sheet opens for it.
              problem && location.state !== "asking"
              ? "inicio:falhou"
              : "inicio"
            : "busca";
  // Decided while rendering, like the trip's frame above, so the sheet's new height and the
  // camera's new frame reach the map in the same commit: the frame is measured for where the
  // sheet is going.
  const sheetKey = `${showing}|${picking ?? ""}`;
  const [sheetShown, setSheetShown] = useState(sheetKey);
  if (phone && sheetKey !== sheetShown) {
    setSheetShown(sheetKey);
    // With nothing to list the sheet stays folded on its one question, and the map has the screen.
    setSnap(picking || showing === "inicio" || showing === "busca" ? "peek" : "half");
  }
  useEffect(() => {
    // A suggestion was just picked with a thumb: the keyboard goes, and the sheet shows the answer.
    const active = document.activeElement;
    if (
      phone &&
      !showing.startsWith("inicio") &&
      showing !== "busca" &&
      active instanceof HTMLElement &&
      active.closest(".citizen-search") &&
      window.matchMedia("(pointer: coarse)").matches
    ) {
      active.blur();
    }
  }, [phone, showing]);

  // At the end of the sheet: the layers, the sections and the legend that float on a wide screen.
  const settings = phone ? (
    <MapSettings
      layers={state.layers}
      onLayersChange={(layers) => dispatch({ type: "layers", layers })}
      onFocus={(focus) => {
        dispatch({ type: "focus", focus });
        setSnap("peek");
      }}
      showSections={!from}
      snapshot={snapshot}
      status={status}
    />
  ) : null;

  // Shown only when there is something to read: options, why there are none, a location failure.
  let panel: ReactNode = null;
  if (state.route && from && to && plano) {
    panel = (
      <RouteCard
        key="caminhos"
        placement={placement}
        informed={from.source !== "gps"}
        honesty={honestyText(trip)}
        after={settings}
      >
        {/* Re-planned for new ends (a swap, another origin): the options come in afresh. */}
        <Refresh
          key={`${from.label}@${from.lng},${from.lat}>${to.label}@${to.lng},${to.lat}`}
          className="route-refresh"
        >
          <TripOptions
            plano={shownPlano ?? plano}
            selectedId={trip ? optionId(trip, chosenIndex) : null}
            loading={false}
            onSelect={setTripId}
            onShowOption={showOption}
            onShowLeg={showLeg}
            onFollow={setSelected}
          />
        </Refresh>
      </RouteCard>
    );
  } else if (problem && !showResult && !phone) {
    panel = (
      <RouteCard
        key="localizacao"
        placement={placement}
        informed={false}
        honesty="Sua localização não sai do aparelho."
      >
        <p className="trip-empty">{problem}</p>
      </RouteCard>
    );
  } else if (showNearby) {
    panel = (
      <NearbyCard
        key="perto"
        placement={placement}
        informed={from?.source !== "gps"}
        after={settings}
        onClose={() => setNearbyClosed(true)}
      >
        <Refresh key={from ? `${from.lng},${from.lat}` : "-"}>
          <NearbyList
            chegadas={chegadas}
            now={now}
            selected={selected}
            terminals={(linha) => index.byId(`linha:${linha}`)?.subtitle ?? null}
            onFollow={setSelected}
          />
        </Refresh>
      </NearbyCard>
    );
  }

  const follow = { vehicles, selected, onSelect: setSelected };
  const showLine = (value: string) => {
    const result = index.byId(`linha:${value}`) ?? index.byId(`metro:${value}`);
    if (!result) return;
    // "Ver a linha" shows the vehicle's whole line and keeps the vehicle selected. A line
    // belongs to the single-bar mode, so a trip being planned is put away first.
    if (state.route) closeRoute();
    pick(result, true);
  };
  const locateControl = (
    <LocateControl
      location={location}
      imprecise={imprecise}
      active={from?.source === "gps"}
      onLocate={async () => {
        const next = await locateMe();
        if (next.state === "live") {
          setNearbyClosed(false);
          dispatch({
            type: "focus",
            focus: { kind: "point", lng: next.place.lng, lat: next.place.lat, zoom: 15 },
          });
        }
        return next;
      }}
      onMark={() => startPicking("from")}
    />
  );
  // The folded sheet shows this much: PEEK_REM and the phone's home indicator under it.
  const peekPx = PEEK_REM * rem + safeBottom;
  const engage = phone ? () => setSnap("peek") : undefined;

  // The phone's sheet always has something to say: a vehicle, a result, a trip, what passes
  // nearby, or how to start.
  let sheet: ReactNode = null;
  let sheetLabel = "Perto de você";
  if (phone) {
    if (selected) {
      sheetLabel = "Veículo";
      sheet = (
        <VehicleFacts
          vehicleId={selected}
          snapshot={snapshot}
          onClose={() => setSelected(null)}
          onShowLine={showLine}
        >
          {settings}
        </VehicleFacts>
      );
    }
    if (!sheet && showResult && picked) {
      sheetLabel = picked.title;
      sheet = (
        <SearchResultCard
          key={`resultado:${picked.id}`}
          placement="sheet"
          result={picked}
          index={index}
          follow={follow}
          onRoute={isPlace(picked) ? () => startRoute() : undefined}
          onPick={(result) => pick(result)}
          after={settings}
        />
      );
    }
    if (!sheet && panel) {
      sheetLabel = from && to ? "Como chegar" : "Perto de você";
      sheet = panel;
    }
    if (!sheet) {
      sheetLabel = state.route ? "Perto de você" : "Linhas e veículos";
      sheet = (
        <SheetWelcome
          route={state.route}
          asking={location.state === "asking"}
          problem={problem}
          loading={state.route && from !== null && busLines === null}
          onLocate={() => {
            void locateMe().then((next) => {
              if (next.state !== "live") return;
              dispatch({
                type: "focus",
                focus: { kind: "point", lng: next.place.lng, lat: next.place.lat, zoom: 15 },
              });
            });
          }}
          onMark={() => startPicking("from")}
          after={settings}
        />
      );
    }
  }

  return (
    <TrafficMap
      chrome="floating"
      snapshot={mapSnapshot}
      line={line}
      layers={state.layers}
      onLayersChange={(layers) => dispatch({ type: "layers", layers })}
      focus={state.focus}
      selected={selected}
      onSelect={setSelected}
      origin={from}
      destination={to}
      trip={state.route ? trip : null}
      picking={picking !== null}
      lite={phone}
      onMapClick={
        picking
          ? (at) => {
              if (!insideRio(at)) {
                setPickOutside(true);
                return;
              }
              const place: Place = { ...at, label: "Ponto no mapa", source: "map", at: now };
              if (picking === "from") {
                setInformed(place);
                // The sheet opens over where the finger was: the camera brings the place back
                // into view (with a destination, the trip's own frame does).
                if (!to) {
                  dispatch({
                    type: "focus",
                    focus: { kind: "point", lng: place.lng, lat: place.lat, zoom: 15 },
                  });
                }
              } else setDestination(place);
              setNearbyClosed(false);
              setPicking(null);
            }
          : undefined
      }
      // On a phone "Minha localização" rides the sheet's edge instead of the map's corner.
      corner={phone ? null : locateControl}
    >
      <CitizenSearch
        index={index}
        picked={picked}
        follow={follow}
        placement={phone ? "top" : "bottom"}
        onEngage={engage}
        onPick={(result) => pick(result)}
        onPickAddress={(lugar: Lugar) => setDestination(placeOfAddress(lugar))}
        onPickOnMap={() => startPicking("to")}
        onClear={() => {
          setSelected(null);
          setToOverride(null);
          setTripId(null);
          dispatch({ type: "clear" });
        }}
        onRoute={isPlace(picked) ? () => startRoute() : undefined}
        routing={state.route}
        // From the switch, focus stays on the switch: its arrow keys move between the two modes.
        onRouting={(on) => (on ? startRoute(false) : closeRoute())}
        findVehicles={findVehicles}
        onPickVehicle={setSelected}
        showResult={showResult}
        card={wide || phone ? null : panel}
        route={{
          destinationLabel: toOverride?.label ?? null,
          originBar: (limit) => (
            <OriginBar
              active={state.route}
              index={index}
              from={from}
              location={location}
              imprecise={imprecise}
              limit={limit}
              focusRequest={originFocus}
              onFrom={(place) => {
                setInformed(place);
                setTripId(null);
                // With no destination yet the answer is what passes there: the camera goes to
                // the place. With one, the trip's own frame takes over.
                if (!to) {
                  dispatch({
                    type: "focus",
                    focus: { kind: "point", lng: place.lng, lat: place.lat, zoom: 15 },
                  });
                }
              }}
              onUseLocation={() => void locateMe()}
              onPickOnMap={() => startPicking("from")}
              onClear={() => {
                setInformed(null);
                setTripId(null);
              }}
              side={phone ? "bottom" : "top"}
              onEngage={engage}
            />
          ),
          swap: <SwapButton active={state.route} disabled={!from || !to} onSwap={swap} />,
          swaps,
        }}
      />
      <AnimatePresence initial={false}>{wide ? panel : null}</AnimatePresence>
      {picking ? (
        <PickHint target={picking} outside={pickOutside} onCancel={() => setPicking(null)} />
      ) : null}
      <SimulationMode
        source={source}
        snapshot={snapshot}
        status={status}
        error={simError}
        onSource={chooseSource}
      />
      {/* The legend card is a wide screen's (styles/map.css), and so is the switch inside it. */}
      <MapLegend snapshot={snapshot} status={status}>
        <SourceSwitch source={source} onSource={chooseSource} />
      </MapLegend>
      {phone ? (
        <CitizenSheet
          snap={snap}
          onSnap={setSnap}
          peekPx={peekPx}
          label={sheetLabel}
          float={locateControl}
        >
          {sheet}
        </CitizenSheet>
      ) : (
        <VehiclePanel
          vehicleId={selected}
          snapshot={snapshot}
          onClose={() => setSelected(null)}
          onShowLine={showLine}
        />
      )}
    </TrafficMap>
  );
}
