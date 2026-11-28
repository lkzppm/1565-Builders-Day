"use client";

import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { type CSSProperties, type ReactNode, useId, useMemo, useState } from "react";
import type { TrafficStatus } from "@/components/map/use-traffic";
import type { MapHighlight } from "@/lib/agent/events";
import {
  formatClock,
  formatCount,
  formatKmh,
  formatKmhRounded,
  formatShare,
  plural,
} from "@/lib/painel/format";
import {
  announcement,
  authorshipNote,
  type CorridorRow,
  cityMetrics,
  corridorRows,
  feedCount,
  type LineRow,
  lineRows,
  type RegionRow,
  regionFacts,
  regionRows,
  type Sample,
  swarmMetrics,
} from "@/lib/painel/metrics";
import { indexSwarm, LEVEL_NAME } from "@/lib/swarm/tree";
import type { Swarm } from "@/lib/swarm/types";
import { SLOW_KMH, type TrafficSnapshot } from "@/lib/traffic/types";
import { AlocacaoPanel } from "../alocacao-panel";
import type { Selection } from "../selection";
import { LevelGlyph, StateChip } from "../swarm-bits";
import { BandLegend, EASE_OUT, type Point, SpeedBar, StatTile, Ticker } from "./bits";
import { Feed } from "./feed";
import { LlmReadingBar } from "./llm-reading-bar";
import { useHistory } from "./use-history";

export type ReportsPanelProps = {
  swarm: Swarm | null;
  snapshot: TrafficSnapshot | null;
  status: TrafficStatus;
  /** True when the panel covers the map: there is room for the whole dashboard. */
  full: boolean;
  /** Pick an agent or a vehicle: the map goes to it and the inspector opens. */
  onSelect: (next: Selection) => void;
  /** A bairro picked in the allocation analysis: a pin on the map. */
  onHighlights?: (highlights: MapHighlight[]) => void;
};

/** Rows listed at most in the lines and corridors tables, worst first. */
export const TABLE_MAX = 40;

const MODE_NAME = { onibus: "ônibus", brt: "BRT", metro: "trens do metrô" } as const;

const series = (history: readonly Sample[], key: Exclude<keyof Sample, "at">): Point[] =>
  history.map((sample) => ({ at: sample.at, value: sample[key] }));

/**
 * What the "Relatórios" side panel shows, below the frame's own header: the city and the swarm in
 * numbers and this reading's reports. One column in the side panel; a dashboard on a grid when it
 * has the room (a container query on .reports, so it is right at any width). Its root scrolls.
 */
export function ReportsPanel(props: ReportsPanelProps) {
  const { swarm, snapshot, status, full } = props;
  const view = swarm && snapshot ? "content" : status.state === "error" ? "error" : "loading";
  return (
    <MotionConfig reducedMotion="user">
      <div
        className="reports"
        data-layout={full ? "grid" : "tabs"}
        aria-busy={view === "loading" ? "true" : undefined}
      >
        {/* The skeleton gives way to the content in place: it fades while the blocks rise in. */}
        <AnimatePresence mode="popLayout" initial={false}>
          {swarm && snapshot ? (
            <motion.div
              key="content"
              className="rp-content"
              data-view="content"
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15, ease: EASE_OUT }}
            >
              <ReportsContent {...props} swarm={swarm} snapshot={snapshot} />
            </motion.div>
          ) : status.state === "error" ? (
            <motion.div
              key="error"
              className="rp-content"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
            >
              <p className="rp-error" role="alert">
                Sem dados da SMTR agora: o GPS dos ônibus não respondeu ({status.message}).
              </p>
              {/* The allocation analysis does not need the live feed: it falls back to the
                  recorded Saturday and says so. */}
              <div className="rp-alocacao rp-scroll">
                <AlocacaoPanel snapshot={null} onHighlights={props.onHighlights ?? noHighlights} />
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="loading"
              className="rp-content"
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15, ease: EASE_OUT }}
            >
              <ReportsSkeleton />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

function ReportsContent({
  swarm,
  snapshot,
  status,
  full,
  onSelect,
  onHighlights,
}: ReportsPanelProps & { swarm: Swarm; snapshot: TrafficSnapshot }) {
  const [tab, setTab] = useState<ReportsTab>("geral");
  const city = useMemo(() => cityMetrics(snapshot), [snapshot]);
  const agents = useMemo(() => swarmMetrics(swarm), [swarm]);
  const regions = useMemo(() => regionRows(swarm, snapshot), [swarm, snapshot]);
  const lines = useMemo(() => lineRows(swarm, snapshot), [swarm, snapshot]);
  const corridors = useMemo(() => corridorRows(swarm), [swarm]);
  const history = useHistory();
  const ids = {
    now: useId(),
    speed: useId(),
    regions: useId(),
    levels: useId(),
    lines: useId(),
    corridors: useId(),
  };

  const index = indexSwarm(swarm);
  const pick = (agentId: string) => {
    const vehicleId = index.byId.get(agentId)?.vehicleId;
    onSelect(vehicleId ? { kind: "vehicle", id: vehicleId } : { kind: "agent", id: agentId });
  };
  // Only the history up to this reading: a sample of a later one may already be in the store.
  const past = history.filter((sample) => sample.at <= snapshot.fetchedAt);
  const readings = past.length;

  const stale = (
    <AnimatePresence initial={false}>
      {status.state === "error" ? (
        <motion.p
          key="stale"
          className="rp-stale"
          role="status"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: EASE_OUT }}
        >
          Sem dados novos da SMTR: mostrando a leitura das {formatClock(snapshot.fetchedAt)}.
        </motion.p>
      ) : null}
    </AnimatePresence>
  );

  const now = (
    <section className="rp-block rp-now" aria-labelledby={ids.now} style={rise(0)}>
      <header className="rp-head">
        <h3 id={ids.now}>A cidade agora</h3>
        <span className="rp-aside">
          {readings > 1
            ? `Tendência desde que você abriu · ${plural(readings, "leitura", "leituras")}`
            : "Tendência desde que você abriu"}
        </span>
      </header>
      <dl className="rp-tiles">
        <StatTile
          wide
          label="Veículos com GPS"
          value={city.measured}
          format={formatCount}
          points={series(past, "vehicles")}
          minSpan={40}
          floor={0}
        />
        <StatTile
          label="Velocidade média"
          value={city.averageKmh}
          unit="km/h"
          format={formatKmh}
          points={series(past, "averageKmh")}
          minSpan={2}
          floor={0}
        />
        <StatTile
          label={`Até ${SLOW_KMH} km/h`}
          value={city.slowShare}
          format={formatShare}
          points={series(past, "slowShare")}
          minSpan={0.04}
          floor={0}
        />
        <StatTile
          label="Agentes críticos"
          value={agents.critical}
          format={formatCount}
          points={series(past, "critical")}
          minSpan={4}
          floor={0}
          tone="critico"
        />
        <StatTile
          wide
          label="Em atenção"
          value={agents.attention}
          format={formatCount}
          points={series(past, "attention")}
          minSpan={4}
          floor={0}
          tone="atencao"
        />
        <StatTile
          label="Agentes acordados"
          value={agents.awake}
          format={formatCount}
          points={series(past, "awake")}
          minSpan={10}
          floor={0}
        />
      </dl>
    </section>
  );

  const speed = (
    <section className="rp-block rp-card" aria-labelledby={ids.speed} style={rise(1)}>
      <header className="rp-head">
        <h3 id={ids.speed}>Velocidade da frota</h3>
        <span className="rp-aside">{formatCount(city.measured)} com GPS</span>
      </header>
      <SpeedBar bands={city.bands} tall />
      <BandLegend bands={city.bands} />
      <p className="rp-modes">
        {city.modes
          .filter((mode) => mode.count > 0)
          .map((mode) => `${formatCount(mode.count)} ${MODE_NAME[mode.mode]}`)
          .join(" · ")}
        {city.estimated > 0 ? (
          <span className="rp-estimate">
            {" "}
            · metrô com posição estimada pela grade horária, fora das velocidades
          </span>
        ) : null}
      </p>
    </section>
  );

  const levels = (
    <section className="rp-block rp-card" aria-labelledby={ids.levels} style={rise(2)}>
      <header className="rp-head">
        <h3 id={ids.levels}>Agentes por nível</h3>
        <span className="rp-aside">{plural(agents.awake, "acordado", "acordados")}</span>
      </header>
      <ul className="rp-levels">
        {agents.levels.map((row) => (
          <li key={row.level} className="rp-level">
            <LevelGlyph level={row.level} />
            <span className="rp-level-name">{LEVEL_NAME[row.level]}</span>
            <span className="rp-level-states">
              <AnimatePresence initial={false}>
                {row.critico > 0 ? (
                  <Pop key="critico">
                    <StateChip state="critico">
                      {formatCount(row.critico)}
                      <span className="sr-only"> críticos</span>
                    </StateChip>
                  </Pop>
                ) : null}
                {row.atencao > 0 ? (
                  <Pop key="atencao">
                    <StateChip state="atencao">
                      {formatCount(row.atencao)}
                      <span className="sr-only"> em atenção</span>
                    </StateChip>
                  </Pop>
                ) : null}
              </AnimatePresence>
            </span>
            <span className="rp-level-count">
              <strong>
                <Ticker value={formatCount(row.awake)} />
              </strong>
              <span className="sr-only"> acordados de </span>
              <span aria-hidden="true"> / </span>
              {formatCount(row.total)}
            </span>
            <span className="rp-level-bar" aria-hidden="true">
              <span
                className="rp-level-fill"
                style={{ "--share": row.total ? row.awake / row.total : 0 } as CSSProperties}
              />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );

  const regionsCard = (
    <section
      className="rp-block rp-card"
      data-fill=""
      aria-labelledby={ids.regions}
      style={rise(2)}
    >
      <header className="rp-head">
        <h3 id={ids.regions}>Regiões</h3>
        <span className="rp-aside">{plural(regions.length, "região", "regiões")}</span>
      </header>
      <ul className="rp-regions rp-scroll">
        {regions.map((row) => (
          <RegionItem key={row.id} row={row} onPick={() => pick(row.agentId)} />
        ))}
      </ul>
    </section>
  );

  const linesCard = (
    <section
      className="rp-block rp-card"
      data-fill="lines"
      aria-labelledby={ids.lines}
      style={rise(3)}
    >
      <header className="rp-head">
        <h3 id={ids.lines}>Linhas com achados</h3>
        {lines.length > 0 ? (
          <span className="rp-aside">
            {feedCount(Math.min(lines.length, TABLE_MAX), lines.length)}
          </span>
        ) : null}
      </header>
      {lines.length ? (
        <LinesTable rows={lines.slice(0, TABLE_MAX)} onPick={pick} />
      ) : (
        <p className="rp-empty">Nenhuma linha com comboio ou lentidão nesta leitura.</p>
      )}
    </section>
  );

  const corridorsCard = (
    <section
      className="rp-block rp-card"
      data-fill="corridors"
      aria-labelledby={ids.corridors}
      style={rise(4)}
    >
      <header className="rp-head">
        <h3 id={ids.corridors}>Corredores</h3>
        {corridors.length > 0 ? (
          <span className="rp-aside">
            {feedCount(Math.min(corridors.length, TABLE_MAX), corridors.length)}
          </span>
        ) : null}
      </header>
      {corridors.length ? (
        <CorridorsTable rows={corridors.slice(0, TABLE_MAX)} onPick={pick} />
      ) : (
        <p className="rp-empty">Nenhum corredor com 3 linhas ou mais nesta leitura.</p>
      )}
    </section>
  );

  const feed = (
    <Feed swarm={swarm} index={index} counts={agents.messages} onPick={pick} style={rise(4)} />
  );
  const honesty = (
    <div className="rp-honesty">
      <p>{authorshipNote(agents.authors)}</p>
      <LlmReadingBar />
    </div>
  );
  // Fleet against population, from the city's open data (lib/alocacao): its own data, not the swarm's.
  const allocation = (
    <div className="rp-alocacao rp-scroll">
      <AlocacaoPanel snapshot={snapshot} onHighlights={onHighlights ?? noHighlights} />
    </div>
  );
  const live = (
    <p className="sr-only" aria-live="polite">
      {announcement(agents)}
    </p>
  );

  // Full screen: an operations console that fits the frame (the allocation analysis stays in the
  // side panel's tabs: the console's grid is the swarm's). The tiles across the top, then four
  // columns of cards; a long list scrolls inside its own card, the page never does.
  if (full) {
    return (
      <>
        {stale}
        {now}
        <div className="rp-grid">
          <div className="rp-col" data-col="a">
            {speed}
            {levels}
          </div>
          <div className="rp-col" data-col="r">
            {regionsCard}
          </div>
          <div className="rp-col" data-col="b">
            {linesCard}
            {corridorsCard}
          </div>
          <div className="rp-col" data-col="c">
            {feed}
            {honesty}
          </div>
        </div>
        {live}
      </>
    );
  }

  // The side panel and the phone sheet: one view at a time, each fitting the panel, and only its
  // list scrolls.
  return (
    <>
      {stale}
      <Tabs
        className="rp-tabs"
        value={tab}
        onValueChange={(next) => {
          if (next !== null) setTab(String(next) as ReportsTab);
        }}
      >
        <TabsList className="rp-tablist" aria-label="Seções dos relatórios">
          <TabsIndicator className="rp-tab-indicator" />
          <TabsTab value="geral">Visão geral</TabsTab>
          <TabsTab value="regioes">Regiões</TabsTab>
          <TabsTab value="linhas">Linhas</TabsTab>
          <TabsTab value="mensagens">Mensagens</TabsTab>
          <TabsTab value="alocacao">Alocação</TabsTab>
        </TabsList>
        <TabsPanel value="geral" keepMounted className="rp-pane" data-pane="geral">
          {now}
          {speed}
          {levels}
          {honesty}
        </TabsPanel>
        <TabsPanel value="regioes" keepMounted className="rp-pane">
          {regionsCard}
        </TabsPanel>
        <TabsPanel value="linhas" keepMounted className="rp-pane">
          {linesCard}
          {corridorsCard}
        </TabsPanel>
        <TabsPanel value="mensagens" keepMounted className="rp-pane">
          {feed}
        </TabsPanel>
        <TabsPanel value="alocacao" className="rp-pane">
          {allocation}
        </TabsPanel>
      </Tabs>
      {live}
    </>
  );
}

type ReportsTab = "geral" | "regioes" | "linhas" | "mensagens" | "alocacao";

const noHighlights = () => {};

/** The arrival order of a card, for the once-per-opening stagger in styles/relatorios.css. */
const rise = (step: number) => ({ "--rise": step }) as CSSProperties;

function RegionItem({ row, onPick }: { row: RegionRow; onPick: () => void }) {
  return (
    <li>
      <button type="button" className="rp-region" data-state={row.state} onClick={onPick}>
        <span className="rp-region-head">
          <span className="rp-region-name">{row.name}</span>
          <StateChip state={row.state} />
        </span>
        <span className="rp-region-facts">
          {regionFacts(row).map((fact, i) => (
            <span key={fact}>
              {i > 0 ? " · " : null}
              <span className="rp-fact">{fact}</span>
            </span>
          ))}
        </span>
        <SpeedBar bands={row.bands} label={`Velocidade em ${row.name}`} />
      </button>
    </li>
  );
}

function LinesTable({ rows, onPick }: { rows: LineRow[]; onPick: (id: string) => void }) {
  return (
    <div className="rp-table-wrap rp-scroll">
      <table className="rp-table" data-table="lines">
        <thead>
          <tr>
            <th scope="col">Linha</th>
            <th scope="col">Estado</th>
            <th scope="col" className="rp-n" data-col="veic">
              Veíc.
            </th>
            <th scope="col" className="rp-n">
              Mediana
            </th>
            <th scope="col">O que a linha achou</th>
          </tr>
        </thead>
        <tbody>
          <AnimatePresence initial={false}>
            {rows.map((row) => (
              <Row key={row.id} state={row.state}>
                <th scope="row">
                  <button
                    type="button"
                    className="rp-pick"
                    aria-label={row.name}
                    onClick={() => onPick(row.id)}
                  >
                    {row.label}
                  </button>
                </th>
                <td>
                  <StateChip state={row.state} />
                </td>
                <td className="rp-n" data-col="veic">
                  {formatCount(row.vehicles)}
                </td>
                <td className="rp-n">
                  {row.medianKmh === null ? "–" : `${formatKmhRounded(row.medianKmh)} km/h`}
                </td>
                <td className="rp-text">{row.finding}</td>
              </Row>
            ))}
          </AnimatePresence>
        </tbody>
      </table>
    </div>
  );
}

function CorridorsTable({ rows, onPick }: { rows: CorridorRow[]; onPick: (id: string) => void }) {
  return (
    <div className="rp-table-wrap rp-scroll">
      <table className="rp-table" data-table="corridors">
        <thead>
          <tr>
            <th scope="col">Corredor</th>
            <th scope="col">Estado</th>
            <th scope="col" className="rp-n">
              Linhas
            </th>
            <th scope="col">Leitura do corredor</th>
          </tr>
        </thead>
        <tbody>
          <AnimatePresence initial={false}>
            {rows.map((row) => (
              <Row key={row.id} state={row.state}>
                <th scope="row">
                  <button
                    type="button"
                    className="rp-pick"
                    aria-label={row.name}
                    onClick={() => onPick(row.id)}
                  >
                    {row.name.replace(/^Corredor /, "")}
                  </button>
                  <span className="rp-sub">{row.region}</span>
                </th>
                <td>
                  <StateChip state={row.state} />
                </td>
                <td className="rp-n">
                  {row.linesWithFindings > 0 ? (
                    <>
                      <strong>{formatCount(row.linesWithFindings)}</strong>
                      <span className="sr-only"> com achados de </span>
                      <span aria-hidden="true"> / </span>
                    </>
                  ) : null}
                  {formatCount(row.lines)}
                </td>
                <td className="rp-text">{row.reading}</td>
              </Row>
            ))}
          </AnimatePresence>
        </tbody>
      </table>
    </div>
  );
}

function ReportsSkeleton() {
  return (
    <>
      <p className="rp-loading" role="status">
        Carregando a leitura do GPS…
      </p>
      <div className="rp-tiles rp-skeleton-tiles" aria-hidden="true">
        {["a", "b", "c", "d"].map((key) => (
          <span key={key} className="rp-tile rp-skeleton-tile">
            <span className="rp-skeleton" data-w="40" />
            <span className="rp-skeleton" data-w="60" data-h="lg" />
          </span>
        ))}
      </div>
      <ul className="rp-skeleton-rows" aria-hidden="true">
        {["a", "b", "c", "d", "e", "f"].map((key) => (
          <li key={key}>
            <span className="rp-skeleton" data-w="30" />
            <span className="rp-skeleton" data-w="80" />
          </li>
        ))}
      </ul>
    </>
  );
}

/** A chip that fades and settles in when its count appears, and out when it goes. */
function Pop({ children }: { children: ReactNode }) {
  return (
    <motion.span
      className="rp-pop"
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92 }}
      transition={{ duration: 0.18, ease: EASE_OUT }}
    >
      {children}
    </motion.span>
  );
}

/** A table row that fades in when its line or corridor joins the list, and out when it leaves. */
function Row({ state, children }: { state: string; children: ReactNode }) {
  return (
    <motion.tr
      layout="position"
      data-state={state}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
    >
      {children}
    </motion.tr>
  );
}
