"use client";

import { useState } from "react";
import { TrafficMap } from "@/components/map/traffic-map";
import { TrafficStats } from "@/components/map/traffic-stats";
import { useTraffic } from "@/components/map/use-traffic";
import type { MapHighlight } from "@/lib/agent/events";
import { AgentPanel } from "./agent-panel";

export function Dashboard() {
  const { snapshot, status } = useTraffic();
  const [highlights, setHighlights] = useState<MapHighlight[]>([]);
  return (
    <div className="dashboard">
      <TrafficMap snapshot={snapshot} highlights={highlights} initialSection="cidade">
        <TrafficStats snapshot={snapshot} status={status} />
      </TrafficMap>
      <AgentPanel onHighlights={setHighlights} />
    </div>
  );
}
