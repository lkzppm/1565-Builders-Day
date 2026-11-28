"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import { MapLegend } from "@/components/map/map-legend";
import { TrafficMap } from "@/components/map/traffic-map";
import { useTraffic } from "@/components/map/use-traffic";
import { VehiclePanel } from "@/components/map/vehicle-panel";
import { buildSearchIndex, type SearchResult } from "@/lib/search";
import { type BusLinePath, loadBusLines } from "@/lib/traffic/bus-lines";
import { nearestPlace } from "@/lib/traffic/places";
import { CitizenSearch } from "./citizen-search";
import { initialSearchState, searchReducer } from "./search-state";

/** For someone at a bus stop: find a line, a station or a place, and see what runs there now. */
export function CitizenView() {
  const { snapshot, status } = useTraffic();
  const [state, dispatch] = useReducer(searchReducer, undefined, () => initialSearchState());
  // The vehicle the map rings and follows, and the right-hand panel describes.
  const [selected, setSelected] = useState<string | null>(null);
  const [busLines, setBusLines] = useState<BusLinePath[] | null>(null);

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

  const index = useMemo(() => buildSearchIndex({ snapshot, busLines }), [snapshot, busLines]);
  // Refreshed by id on every reading so the vehicle count follows; kept as picked if it drops out.
  const picked = state.picked ? (index.byId(state.picked.id) ?? state.picked) : null;
  const line = state.line;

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
    dispatch({ type: "pick", result });
  }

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
    >
      <CitizenSearch
        index={index}
        picked={picked}
        follow={{ vehicles, selected, onSelect: setSelected }}
        onPick={(result) => pick(result)}
        onClear={() => {
          setSelected(null);
          dispatch({ type: "clear" });
        }}
      />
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
