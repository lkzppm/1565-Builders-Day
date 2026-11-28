"use client";

import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { type CSSProperties, useId, useState } from "react";
import { formatCount } from "@/lib/painel/format";
import {
  FEED_FILTERS,
  type FeedFilter,
  feedCount,
  feedOf,
  type SwarmMetrics,
  stripSpeaker,
} from "@/lib/painel/metrics";
import { agentName, MESSAGE_KIND, STATE_NAME, type SwarmIndex } from "@/lib/swarm/tree";
import type { Swarm, SwarmMessage } from "@/lib/swarm/types";
import { EASE_OUT } from "./bits";

/** Messages listed at most; the feed is most severe first, so the cut drops the calm ones. */
export const FEED_MAX = 60;

const FILTER_NAME: Record<FeedFilter, string> = {
  todas: "Todas",
  relatorio: "Relatórios",
  consulta: "Consultas",
  diretiva: "Diretivas",
};

const FILTER_EMPTY: Record<FeedFilter, string> = {
  todas: "Nenhuma mensagem nesta leitura.",
  relatorio: "Nenhum relatório nesta leitura.",
  consulta: "Nenhuma consulta nesta leitura.",
  diretiva: "Nenhuma diretiva nesta leitura.",
};

/** This reading's messages, filtered by kind. A message picks the agent that sent it. */
export function Feed({
  swarm,
  index,
  counts,
  onPick,
  style,
}: {
  swarm: Swarm;
  index: SwarmIndex;
  counts: SwarmMetrics["messages"];
  onPick: (agentId: string) => void;
  style?: CSSProperties;
}) {
  const [filter, setFilter] = useState<FeedFilter>("todas");
  const title = useId();
  const { items, total } = feedOf(swarm, filter, FEED_MAX);
  const countOf = (value: FeedFilter) => (value === "todas" ? counts.total : counts[value]);
  const name = (id: string) => {
    const agent = index.byId.get(id);
    return agent ? agentName(agent) : id;
  };
  // The row already names the sender: "474: comboio…" reads "Comboio…".
  const said = (id: string, text: string) => {
    const agent = index.byId.get(id);
    return agent ? stripSpeaker(text, agent.label) : text;
  };

  return (
    <section className="rp-block rp-card rp-feed" aria-labelledby={title} style={style}>
      <header className="rp-head">
        <h3 id={title}>Mensagens desta leitura</h3>
        {total > 0 ? <span className="rp-aside">{feedCount(items.length, total)}</span> : null}
      </header>
      {counts.total > 0 ? (
        <SegmentedControl
          className="rp-filter"
          aria-label="Filtrar mensagens por tipo"
          value={filter}
          onValueChange={(next) => {
            if (next) setFilter(next as FeedFilter);
          }}
        >
          <SegmentedControlIndicator />
          {FEED_FILTERS.map((value) => (
            <SegmentedControlItem key={value} value={value}>
              {FILTER_NAME[value]}
              <span className="rp-filter-count">{formatCount(countOf(value))}</span>
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      ) : null}
      {/* One stage for the list and its empty states, so a filter that empties the list crossfades
          into the sentence instead of flashing an empty box. */}
      <div className="rp-feed-stage">
        <AnimatePresence mode="popLayout" initial={false}>
          {counts.total === 0 || items.length === 0 ? (
            <motion.p
              key={counts.total === 0 ? "quiet" : `none-${filter}`}
              className="rp-empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
            >
              {counts.total === 0
                ? "Nenhum agente acordado: operação dentro do esperado."
                : FILTER_EMPTY[filter]}
            </motion.p>
          ) : (
            <motion.div
              key="list"
              className="rp-feed-viewport rp-scroll"
              role="region"
              aria-label="Lista de mensagens"
              tabIndex={0}
              layoutScroll
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
            >
              <ol className="rp-messages">
                <AnimatePresence mode="popLayout" initial={false}>
                  {items.map((message) => (
                    <FeedRow
                      key={message.id}
                      message={message}
                      from={name(message.from)}
                      to={name(message.to)}
                      text={said(message.from, message.text)}
                      onPick={onPick}
                    />
                  ))}
                </AnimatePresence>
              </ol>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

/**
 * One message. While it leaves (filter change, new reading) it stays on screen for its fade, but
 * `inert` and `aria-hidden` take it out of the tab order and the accessibility tree at once, so a
 * stale row can't be pressed or announced.
 */
function FeedRow({
  message,
  from,
  to,
  text,
  onPick,
}: {
  message: SwarmMessage;
  from: string;
  to: string;
  text: string;
  onPick: (agentId: string) => void;
}) {
  const present = useIsPresent();
  return (
    <motion.li
      layout="position"
      data-state={message.state}
      data-kind={message.kind}
      inert={!present}
      aria-hidden={present ? undefined : true}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.15, ease: EASE_OUT } }}
      transition={{ duration: 0.22, ease: EASE_OUT }}
    >
      <button type="button" className="rp-msg" onClick={() => onPick(message.from)}>
        <span className="rp-msg-dot" aria-hidden="true" />
        <span className="rp-msg-body">
          <span className="rp-msg-route">
            <span className="rp-msg-kind">
              <span aria-hidden="true">{MESSAGE_KIND[message.kind].arrow} </span>
              {MESSAGE_KIND[message.kind].name}
            </span>{" "}
            {from}
            <span aria-hidden="true"> → </span>
            <span className="sr-only"> para </span>
            {to}
            <span className="sr-only">, estado {STATE_NAME[message.state]}</span>
          </span>
          <span className="rp-msg-text">{text}</span>
        </span>
      </button>
    </motion.li>
  );
}
