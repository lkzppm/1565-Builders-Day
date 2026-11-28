"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import { MapLegend } from "@/components/map/map-legend";
import { TrafficMap } from "@/components/map/traffic-map";
import { useTraffic } from "@/components/map/use-traffic";
import { VehiclePanel } from "@/components/map/vehicle-panel";
import { nearby } from "@/lib/cidadao/nearby";
import { planLight } from "@/lib/cidadao/plan";
import type { Opcao, Place } from "@/lib/cidadao/types";
import { buildSearchIndex, type SearchResult } from "@/lib/search";
import { type BusLinePath, loadBusLines } from "@/lib/traffic/bus-lines";
import { nearestPlace } from "@/lib/traffic/places";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import type { MapFocus } from "@/lib/traffic/view";
import { CitizenSearch } from "./citizen-search";
import { LocateControl, PickHint } from "./locate-control";
import { NearbyList } from "./nearby-list";
import { NearbyCard, RouteCard } from "./route-card";
import { optionId } from "./route-format";
import { focusCenter, initialSearchState, searchReducer } from "./search-state";
import { OriginBar, originProblem, SwapButton } from "./trip-fields";
import { TripOptions } from "./trip-options";
import { insideRio, useLocation, useSettledPlace } from "./use-location";

const NEARBY_LIMIT = 6;

/** The camera's frame for a whole trip: every drawn point, and both ends. */
function tripBounds(from: Place, to: Place, opcao: Opcao | null): MapFocus {
  const points: [number, number][] = [
    [from.lng, from.lat],
    [to.lng, to.lat],
  ];
  for (const perna of opcao?.pernas ?? []) points.push(...(perna.tracado ?? []));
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

const isPlace = (result: SearchResult | null) =>
  result !== null && (result.kind === "lugar" || result.kind === "estacao");

/** For someone at a bus stop: find a line, a station or a place, and see what runs there now. */
export function CitizenView() {
  const { snapshot, status } = useTraffic();
  const [state, dispatch] = useReducer(searchReducer, undefined, () => initialSearchState());
  // The vehicle the map rings and follows, and the right-hand panel describes.
  const [selected, setSelected] = useState<string | null>(null);
  const [busLines, setBusLines] = useState<BusLinePath[] | null>(null);

  // The reading before the current one: it gives each vehicle's real speed along its path.
  const [readings, setReadings] = useState<{
    current: TrafficSnapshot | null;
    previous: TrafficSnapshot | null;
  }>({ current: snapshot, previous: null });
  if (readings.current !== snapshot) setReadings({ current: snapshot, previous: readings.current });
  const previous = readings.current === snapshot ? readings.previous : readings.current;
  // Every estimate counts from the reading's own time, never from the clock during render.
  const now = snapshot?.fetchedAt ?? 0;

  const { location, imprecise, live, locate } = useLocation();
  // A place typed or marked on the map: it holds until changed or until "Minha localização".
  const [informed, setInformed] = useState<Place | null>(null);
  // After a swap the destination is no longer the picked result.
  const [swappedTo, setSwappedTo] = useState<Place | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickOutside, setPickOutside] = useState(false);
  const [tripId, setTripId] = useState<string | null>(null);
  const [nearbyClosed, setNearbyClosed] = useState(false);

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
      if (event.key === "Escape") setPicking(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picking]);

  const index = useMemo(() => buildSearchIndex({ snapshot, busLines }), [snapshot, busLines]);
  // Refreshed by id on every reading so the vehicle count follows; kept as picked if it drops out.
  const picked = state.picked ? (index.byId(state.picked.id) ?? state.picked) : null;
  const line = state.line;

  const from = useSettledPlace(informed ?? live);
  const pickedPlace = useMemo<Place | null>(() => {
    if (!state.picked || !isPlace(state.picked)) return null;
    const center = focusCenter(state.picked.focus);
    return { ...center, label: state.picked.title, source: "typed", at: 0 };
  }, [state.picked]);
  const to = state.route ? (swappedTo ?? pickedPlace) : null;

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

  const showNearby = !picked && !state.route && from !== null && !nearbyClosed && busLines !== null;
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

  function pick(result: SearchResult, keepSelected = false) {
    if (!keepSelected) setSelected(null);
    setSwappedTo(null);
    setTripId(null);
    dispatch({ type: "pick", result });
  }

  async function locateMe() {
    const next = await locate();
    if (next.state !== "live") return next;
    // The GPS wins over a place informed by hand once the person asks for it.
    setInformed(null);
    if (swappedTo?.source === "gps") setSwappedTo(next.place);
    return next;
  }

  function startPicking() {
    setPickOutside(false);
    setPicking(true);
  }

  // "Como chegar" or "Traçar rota": the press is the gesture the browser needs to ask for the
  // position, so a first visit asks here; otherwise the origin bar takes focus.
  function startRoute() {
    // A line is not somewhere to go: route mode starts without it.
    if (state.picked && !isPlace(state.picked)) dispatch({ type: "clear" });
    setTripId(null);
    dispatch({ type: "route", on: true });
    if (!from && location.state === "off") void locateMe();
  }

  function closeRoute() {
    setSwappedTo(null);
    setPicking(false);
    setTripId(null);
    dispatch({ type: "route", on: false });
  }

  function swap() {
    if (!from || !to) return;
    // A GPS origin sent to "Para" comes back as the live position when swapped again.
    setInformed(
      to.source === "gps" ? null : { ...to, source: to.source === "map" ? "map" : "typed" },
    );
    setSwappedTo(from);
    setTripId(null);
  }

  const problem = from ? null : originProblem(location, imprecise);

  return (
    <TrafficMap
      chrome="floating"
      snapshot={snapshot}
      line={line}
      layers={state.layers}
      onLayersChange={(layers) => dispatch({ type: "layers", layers })}
      focus={state.focus}
      selected={selected}
      onSelect={setSelected}
      origin={from}
      destination={to}
      trip={state.route ? trip : null}
      picking={picking}
      onMapClick={
        picking
          ? (at) => {
              if (!insideRio(at)) {
                setPickOutside(true);
                return;
              }
              setInformed({ ...at, label: "Ponto no mapa", source: "map", at: now });
              setNearbyClosed(false);
              setPicking(false);
            }
          : undefined
      }
      corner={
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
          onMark={startPicking}
        />
      }
    >
      <CitizenSearch
        index={index}
        picked={picked}
        follow={{ vehicles, selected, onSelect: setSelected }}
        onPick={(result) => pick(result)}
        onClear={() => {
          setSelected(null);
          setSwappedTo(null);
          setTripId(null);
          dispatch({ type: "clear" });
        }}
        onRoute={isPlace(picked) ? startRoute : undefined}
        onStartRoute={startRoute}
        route={
          state.route
            ? {
                destinationLabel: swappedTo?.label ?? null,
                originBar: (limit) => (
                  <OriginBar
                    index={index}
                    from={from}
                    location={location}
                    imprecise={imprecise}
                    limit={limit}
                    autoFocus={!from && location.state !== "asking"}
                    onFrom={(place) => {
                      setInformed(place);
                      setTripId(null);
                    }}
                    onUseLocation={() => void locateMe()}
                    onPickOnMap={startPicking}
                    onClose={closeRoute}
                  />
                ),
                swap: <SwapButton disabled={!from || !to} onSwap={swap} />,
                card: (
                  <RouteCard informed={from !== null && from.source !== "gps"}>
                    {problem ? (
                      <p className="trip-empty">{problem}</p>
                    ) : !from ? (
                      <p className="trip-empty">De onde você sai? Escreva ou escolha no mapa.</p>
                    ) : !to ? (
                      <p className="trip-empty">Para onde você vai? Escreva o destino em “Para”.</p>
                    ) : (
                      <TripOptions
                        plano={plano}
                        selectedId={trip ? optionId(trip, chosenIndex) : null}
                        loading={busLines === null}
                        onSelect={setTripId}
                        onFollow={setSelected}
                      />
                    )}
                  </RouteCard>
                ),
              }
            : null
        }
        idleCard={
          showNearby ? (
            <NearbyCard informed={from?.source !== "gps"} onClose={() => setNearbyClosed(true)}>
              <NearbyList
                chegadas={chegadas}
                now={now}
                selected={selected}
                onFollow={setSelected}
              />
            </NearbyCard>
          ) : null
        }
      />
      {picking ? <PickHint outside={pickOutside} onCancel={() => setPicking(false)} /> : null}
      <MapLegend snapshot={snapshot} status={status} />
      <VehiclePanel
        vehicleId={selected}
        snapshot={snapshot}
        onClose={() => setSelected(null)}
        onShowLine={(value) => {
          const result = index.byId(`linha:${value}`) ?? index.byId(`metro:${value}`);
          // "Ver a linha" shows the vehicle's whole line and keeps the vehicle selected.
          if (result) pick(result, true);
        }}
      />
    </TrafficMap>
  );
}
