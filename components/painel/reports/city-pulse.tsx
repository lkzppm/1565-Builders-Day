"use client";

import { AnimatePresence, motion } from "motion/react";
import { useId, useMemo } from "react";
import type { TrafficStatus } from "@/components/map/use-traffic";
import { formatCount, formatKmh, formatShare, plural } from "@/lib/painel/format";
import { cityMetrics, swarmMetrics } from "@/lib/painel/metrics";
import type { Swarm } from "@/lib/swarm/types";
import { SLOW_KMH, type TrafficSnapshot } from "@/lib/traffic/types";
import { EASE_OUT, Ticker } from "./bits";
import { useRecordHistory } from "./use-history";

export type CityPulseProps = {
  swarm: Swarm | null;
  snapshot: TrafficSnapshot | null;
  status: TrafficStatus;
  /** Open the "Relatórios" side panel: the strip is the short form of that dashboard. */
  onOpenReports: () => void;
};

/**
 * The city in four numbers, a small strip at the top left of the Prefeitura's map. The whole strip
 * opens the reports. It also feeds the session's history, since it is always mounted.
 */
export function CityPulse({ swarm, snapshot, status, onOpenReports }: CityPulseProps) {
  const city = useMemo(() => cityMetrics(snapshot), [snapshot]);
  const agents = useMemo(() => swarmMetrics(swarm), [swarm]);
  useRecordHistory(snapshot, swarm, city, agents);
  const described = useId();

  const failed = status.state === "error" && !snapshot;
  const ready = snapshot !== null && city.measured > 0;

  const summary = failed
    ? "Sem dados da SMTR agora."
    : !ready
      ? "Carregando a leitura do GPS."
      : `${[
          `${plural(city.measured, "veículo", "veículos")} com GPS`,
          city.averageKmh === null ? "" : `média de ${formatKmh(city.averageKmh)} km/h`,
          city.slowShare === null ? "" : `${formatShare(city.slowShare)} até ${SLOW_KMH} km/h`,
          swarm ? plural(agents.critical, "agente crítico", "agentes críticos") : "",
        ]
          .filter(Boolean)
          .join(", ")}.`;

  return (
    <button
      type="button"
      className="city-pulse material"
      aria-label="Abrir os relatórios"
      aria-describedby={described}
      data-state={failed ? "error" : ready ? "live" : "loading"}
      onClick={onOpenReports}
    >
      <span id={described} className="sr-only">
        {summary}
      </span>
      <AnimatePresence mode="popLayout" initial={false}>
        {failed ? (
          <motion.span
            key="error"
            className="cp-message"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
          >
            <span className="cp-error-dot" />
            Sem dados da SMTR agora
          </motion.span>
        ) : (
          <motion.span
            key="stats"
            className="cp-stats"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
          >
            <Stat rank={1} label="Veículos" value={ready ? formatCount(city.measured) : "–"} />
            <Stat
              rank={2}
              label="Média"
              value={ready && city.averageKmh !== null ? formatKmh(city.averageKmh) : "–"}
              unit="km/h"
            />
            <Stat
              rank={3}
              label={`Até ${SLOW_KMH} km/h`}
              value={ready && city.slowShare !== null ? formatShare(city.slowShare) : "–"}
            />
            <Stat
              rank={4}
              label="Críticos"
              value={ready && swarm ? formatCount(agents.critical) : "–"}
              tone={agents.critical > 0 ? "critico" : undefined}
            />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

function Stat({
  rank,
  label,
  value,
  unit,
  tone,
}: {
  rank: number;
  label: string;
  value: string;
  unit?: string;
  tone?: "critico";
}) {
  return (
    <span className="cp-stat" data-rank={rank} data-tone={tone}>
      <span className="cp-value">
        {rank === 4 ? <span className="cp-tone-dot" /> : null}
        <Ticker value={value} />
        {unit ? <span className="cp-unit">{unit}</span> : null}
      </span>
      <span className="cp-label">{label}</span>
    </span>
  );
}
