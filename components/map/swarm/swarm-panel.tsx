"use client";

import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@ui-sdk/react/scroll-area";
import { useMemo } from "react";
import {
  SWARM_LEVELS,
  type Swarm,
  type SwarmAgent,
  type SwarmLevel,
  type SwarmMessage,
  type SwarmState,
} from "@/lib/swarm/types";

/** Messages listed at most; the feed is most severe first, so the cut drops the calm ones. */
const FEED_MAX = 40;

const LEVEL_NAME: Record<SwarmLevel, string> = {
  regional: "Regional",
  rota: "Corredor",
  linha: "Linha",
  veiculo: "Veículo",
};
const STATE_NAME: Record<SwarmState, string> = {
  ok: "normal",
  atencao: "atenção",
  critico: "crítico",
};
const KIND: Record<SwarmMessage["kind"], { name: string; arrow: string }> = {
  relatorio: { name: "Relatório", arrow: "↑" },
  consulta: { name: "Consulta", arrow: "↓" },
  diretiva: { name: "Diretiva", arrow: "↓" },
};

const clock = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "America/Sao_Paulo",
});
const count = new Intl.NumberFormat("pt-BR");

function agentName(agent: SwarmAgent | undefined, fallback: string): string {
  if (!agent) return fallback;
  if (agent.level === "linha")
    return agent.mode === "metro" ? `Metrô ${agent.label}` : `Linha ${agent.label}`;
  if (agent.level === "veiculo") {
    const kind = agent.mode === "brt" ? "BRT" : agent.mode === "metro" ? "Trem" : "Ônibus";
    return `${kind} ${agent.label}`;
  }
  return agent.label;
}

type LevelRow = {
  level: SwarmLevel;
  awake: number;
  total: number;
  critico: number;
  atencao: number;
};

function summarize(swarm: Swarm) {
  const rows = new Map<SwarmLevel, LevelRow>(
    SWARM_LEVELS.map((level) => [level, { level, awake: 0, total: 0, critico: 0, atencao: 0 }]),
  );
  let llm = 0;
  for (const agent of swarm.agents) {
    const row = rows.get(agent.level) as LevelRow;
    row.total++;
    if (agent.awake) row.awake++;
    if (agent.state === "critico") row.critico++;
    if (agent.state === "atencao") row.atencao++;
    if (agent.author.startsWith("llm:")) llm++;
  }
  const byId = new Map(swarm.agents.map((agent) => [agent.id, agent]));
  return {
    // Top of the tree first, as the map draws it.
    rows: [...SWARM_LEVELS].reverse().map((level) => rows.get(level) as LevelRow),
    awake: swarm.agents.some((agent) => agent.awake),
    llm,
    rules: swarm.agents.length - llm,
    byId,
  };
}

/**
 * The swarm in words: how many agents of each level are awake and the messages of this tick.
 * Content only: the page gives it a surface and a place.
 */
export function SwarmPanel({ swarm }: { swarm: Swarm | null }) {
  const view = useMemo(() => (swarm ? summarize(swarm) : null), [swarm]);

  if (!swarm || !view) {
    return (
      <section className="swarm-panel" aria-label="Enxame de agentes" aria-busy="true">
        <PanelHead tick={null} />
        <ul className="swarm-levels" aria-hidden="true">
          {SWARM_LEVELS.map((level) => (
            <li key={level} className="swarm-level" data-loading="">
              <LevelGlyph level={level} />
              <span className="swarm-level-name">{LEVEL_NAME[level]}</span>
            </li>
          ))}
        </ul>
        <p className="swarm-note">Carregando o enxame…</p>
      </section>
    );
  }

  // Only the escalations above the vehicles go to the live region, and only when they change:
  // a screen reader hears "3 críticos" once, not the whole feed every 20 seconds.
  const upper = view.rows.filter((row) => row.level !== "veiculo");
  const critical = upper.reduce((sum, row) => sum + row.critico, 0);
  const attention = upper.reduce((sum, row) => sum + row.atencao, 0);
  const announcement = `Enxame: ${critical} ${critical === 1 ? "agente crítico" : "agentes críticos"} e ${attention} em atenção acima dos veículos.`;
  const feed = swarm.messages.slice(0, FEED_MAX);

  return (
    <section className="swarm-panel" aria-label="Enxame de agentes">
      <PanelHead tick={swarm.tick} />
      <ul className="swarm-levels" aria-label="Agentes acordados por nível">
        {view.rows.map((row) => (
          <li key={row.level} className="swarm-level">
            <LevelGlyph level={row.level} />
            <span className="swarm-level-name">{LEVEL_NAME[row.level]}</span>
            <span className="swarm-level-states">
              {row.critico > 0 && (
                <span className="swarm-chip" data-state="critico">
                  {count.format(row.critico)}
                  <span className="sr-only"> críticos</span>
                </span>
              )}
              {row.atencao > 0 && (
                <span className="swarm-chip" data-state="atencao">
                  {count.format(row.atencao)}
                  <span className="sr-only"> em atenção</span>
                </span>
              )}
            </span>
            <span className="swarm-level-count">
              <strong>{count.format(row.awake)}</strong>
              <span aria-hidden="true">/</span>
              <span className="sr-only"> acordados de </span>
              {count.format(row.total)}
            </span>
            <span
              className="swarm-level-bar"
              aria-hidden="true"
              style={{ "--share": row.total ? row.awake / row.total : 0 } as React.CSSProperties}
            />
          </li>
        ))}
      </ul>

      <p className="swarm-honesty">
        {view.llm === 0
          ? "Relatórios escritos por regras sobre o GPS ao vivo. Os agentes LLM de cada nível entram com o motor do time."
          : `${count.format(view.llm)} relatórios escritos por agentes LLM e ${count.format(view.rules)} por regras, sobre o GPS ao vivo.`}
      </p>

      <div className="swarm-feed-head">
        <h3 id="swarm-feed-title">Mensagens desta leitura</h3>
        {swarm.messages.length > 0 && (
          <span className="swarm-feed-count">
            {swarm.messages.length > feed.length
              ? `${feed.length} de ${count.format(swarm.messages.length)}`
              : count.format(swarm.messages.length)}
          </span>
        )}
      </div>

      {!view.awake || feed.length === 0 ? (
        <p className="swarm-note">Nenhum agente acordado: operação dentro do esperado.</p>
      ) : (
        <ScrollArea className="swarm-feed">
          <ScrollAreaViewport
            className="swarm-feed-viewport"
            role="region"
            aria-labelledby="swarm-feed-title"
            tabIndex={0}
          >
            <ScrollAreaContent>
              <ol className="swarm-messages">
                {feed.map((message) => (
                  <li
                    key={message.id}
                    className="swarm-message"
                    data-state={message.state}
                    data-kind={message.kind}
                  >
                    <span className="swarm-dot" aria-hidden="true" />
                    <div className="swarm-message-body">
                      <p className="swarm-route">
                        <span className="swarm-kind">
                          <span aria-hidden="true">{KIND[message.kind].arrow} </span>
                          {KIND[message.kind].name}
                        </span>{" "}
                        {agentName(view.byId.get(message.from), message.from)}
                        <span aria-hidden="true"> → </span>
                        <span className="sr-only"> para </span>
                        {agentName(view.byId.get(message.to), message.to)}
                        <span className="sr-only">, estado {STATE_NAME[message.state]}</span>
                      </p>
                      <p className="swarm-text">{message.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </ScrollAreaContent>
          </ScrollAreaViewport>
          <ScrollAreaScrollbar className="swarm-scrollbar" orientation="vertical">
            <ScrollAreaThumb className="swarm-thumb" />
          </ScrollAreaScrollbar>
        </ScrollArea>
      )}

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}

function PanelHead({ tick }: { tick: number | null }) {
  return (
    <header className="swarm-head">
      <h2>Enxame de agentes</h2>
      <p>
        {tick === null
          ? "Aguardando a leitura do GPS"
          : `Leitura do GPS das ${clock.format(new Date(tick * 1000))}`}
      </p>
    </header>
  );
}

/** The silhouette of each level's character, in miniature: antenna, cap, visor, crown. */
function LevelGlyph({ level }: { level: SwarmLevel }) {
  return (
    <svg
      className="swarm-glyph"
      data-level={level}
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
    >
      {level === "veiculo" && (
        <>
          <line x1="8" y1="1.5" x2="8" y2="4.5" />
          <circle cx="8" cy="1.6" r="1.1" data-fill="" />
          <circle cx="8" cy="9.5" r="4.6" />
          <rect x="5" y="8" width="6" height="3" rx="1" data-fill="" />
        </>
      )}
      {level === "linha" && (
        <>
          <path d="M4 5.5h8l-.6-3.2H4.6Z" data-fill="" />
          <path d="M3 5.5h10" />
          <circle cx="8" cy="10" r="4" />
          <rect x="5.5" y="9" width="5" height="2.4" rx="1" data-fill="" />
        </>
      )}
      {level === "rota" && (
        <>
          <path d="M5.5 4.5 4.5 1.5M10.5 4.5l1-3" />
          <rect x="2.5" y="5" width="11" height="9" rx="3.5" />
          <rect x="4" y="8" width="8" height="2.6" rx="1.3" data-fill="" />
        </>
      )}
      {level === "regional" && (
        <>
          <path d="M3.5 6 3 1.8l2.6 2.4L8 1l2.4 3.2L13 1.8 12.5 6Z" data-fill="" />
          <rect x="2.5" y="6" width="11" height="8.5" rx="3.5" />
          <rect x="4.5" y="8.5" width="7" height="2.6" rx="1.2" data-fill="" />
        </>
      )}
    </svg>
  );
}
