"use client";

import { DrawerClose, DrawerTitle } from "@ui-sdk/react/drawer";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { Toggle } from "@ui-sdk/react/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode, RefObject } from "react";
import type { TrafficStatus } from "@/components/map/use-traffic";
import { buttonClass } from "@/components/ui/button";
import { BotIcon, CloseIcon, CollapseIcon, ExpandIcon, ReportsIcon } from "@/components/ui/icons";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { type Agent, agentState } from "../agent-panel";
import { PANELS, type PanelId } from "../selection";
import { PANEL_NAMES } from "./dock-state";

export const PANEL_ICONS = { relatorios: ReportsIcon, analista: BotIcon } as const;

export type BubbleRefs = RefObject<Partial<Record<PanelId, HTMLButtonElement | null>>>;

const clock = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short" });
// --ease-out, quick: badges and the live dot are small and change often.
const POP = { duration: 0.18, ease: [0.23, 1, 0.32, 1] as const };

/**
 * The two bubble buttons at the bottom right of the map. Each toggles its panel and carries its
 * state at a glance: the critical agents of this reading, the analyst working and its decisions.
 */
export function DockBubbles({
  open,
  panelId,
  critical,
  agent,
  refs,
  hidden,
  onPress,
}: {
  open: PanelId | null;
  panelId: string;
  critical: number;
  agent: Agent;
  refs: BubbleRefs;
  /** Covered by a full-screen panel: out of the tab order too. */
  hidden: boolean;
  onPress: (panel: PanelId) => void;
}) {
  const analyst = agentState(agent);
  const reduce = useReducedMotion() ?? false;
  const counts: Record<PanelId, number> = {
    relatorios: critical,
    analista: agent.proposals.length,
  };
  const pop = {
    initial: reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 },
    animate: reduce ? { opacity: 1 } : { opacity: 1, scale: 1 },
    exit: reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 },
    transition: POP,
  };
  const tips: Record<PanelId, string> = {
    relatorios: [
      PANEL_NAMES.relatorios.title,
      critical ? `${critical} ${critical === 1 ? "agente crítico" : "agentes críticos"}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    analista: [PANEL_NAMES.analista.title, analyst.label, analyst.decisions]
      .filter(Boolean)
      .join(" · "),
  };

  return (
    <div className="dock-bubbles" inert={hidden} data-hidden={hidden || undefined}>
      {PANELS.map((panel) => {
        const Icon = PANEL_ICONS[panel];
        const pressed = open === panel;
        return (
          <Tooltip key={panel}>
            <TooltipTrigger
              ref={(element: HTMLButtonElement | null) => {
                refs.current[panel] = element;
              }}
              className="dock-bubble"
              data-panel={panel}
              data-open={pressed || undefined}
              aria-label={PANEL_NAMES[panel].short}
              aria-expanded={pressed}
              aria-controls={pressed ? panelId : undefined}
              onClick={() => onPress(panel)}
            >
              <span className="dock-bubble-icon">
                <Icon />
                <AnimatePresence initial={false}>
                  {panel === "analista" && agent.running ? (
                    <motion.span
                      key="live"
                      className="dock-bubble-live"
                      aria-hidden="true"
                      {...pop}
                    />
                  ) : null}
                </AnimatePresence>
              </span>
              <span className="dock-bubble-name" aria-hidden="true">
                {PANEL_NAMES[panel].short}
              </span>
              <AnimatePresence initial={false}>
                {counts[panel] > 0 ? (
                  <motion.span
                    key="badge"
                    className="dock-bubble-badge"
                    data-tone={panel === "relatorios" ? "danger" : "accent"}
                    aria-hidden="true"
                    {...pop}
                  >
                    <motion.span
                      key={counts[panel]}
                      className="dock-bubble-count"
                      initial={reduce ? false : { opacity: 0, y: -3 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={POP}
                    >
                      {counts[panel]}
                    </motion.span>
                  </motion.span>
                ) : null}
              </AnimatePresence>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={8} className="dock-tip">
              {tips[panel]}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** One line under the panel's title: the GPS reading's time, or what the analyst is doing. */
export function PanelStatus({
  panel,
  agent,
  demo,
  snapshot,
  status,
}: {
  panel: PanelId;
  agent: Agent;
  demo: boolean;
  snapshot: TrafficSnapshot | null;
  status: TrafficStatus;
}) {
  if (panel === "relatorios") {
    const tone = status.state === "error" ? "error" : snapshot ? "live" : "idle";
    return (
      <p className="analyst-state dock-status" data-tone={tone}>
        <span className="analyst-state-dot" aria-hidden="true" />
        {status.state === "error"
          ? "Sem dados da SMTR agora"
          : snapshot
            ? `Leitura do GPS às ${clock.format(snapshot.fetchedAt * 1000)}`
            : "Carregando a leitura…"}
      </p>
    );
  }
  const state = agentState(agent);
  return (
    <p className="analyst-state dock-status" data-tone={state.tone} role="status">
      <span className="analyst-state-dot" aria-hidden="true" />
      {state.label}
      {state.decisions ? <span>· {state.decisions}</span> : null}
      {demo ? <span className="analyst-demo">dados de demonstração</span> : null}
    </p>
  );
}

/**
 * The panel's header: its icon, title and status, a switch to the other panel (the bubbles are
 * covered in full screen), full screen and close. In the phone's sheet the title and the close
 * button are the drawer's own parts and there is no full screen.
 */
export function PanelHead({
  panel,
  titleId,
  status,
  full,
  sheet = false,
  onSwap,
  onFull,
  onClose,
}: {
  panel: PanelId;
  titleId: string;
  status: ReactNode;
  full: boolean;
  sheet?: boolean;
  onSwap: (panel: PanelId) => void;
  onFull?: (full: boolean) => void;
  onClose: () => void;
}) {
  const Icon = PANEL_ICONS[panel];
  const iconButton = buttonClass({ variant: "quiet", size: "sm", iconOnly: true });
  return (
    <header className="dock-head">
      <span key={`icon-${panel}`} className="dock-head-icon" aria-hidden="true">
        <Icon />
      </span>
      <div key={`title-${panel}`} className="dock-title">
        {sheet ? (
          <DrawerTitle id={titleId}>{PANEL_NAMES[panel].title}</DrawerTitle>
        ) : (
          <h2 id={titleId}>{PANEL_NAMES[panel].title}</h2>
        )}
        {status}
      </div>
      <div className="dock-actions">
        <SegmentedControl
          className="dock-switch"
          aria-label="Painel"
          value={panel}
          onValueChange={(next) => {
            if (next === "relatorios" || next === "analista") onSwap(next);
          }}
        >
          <SegmentedControlIndicator className="dock-switch-indicator" />
          {PANELS.map((item) => {
            const ItemIcon = PANEL_ICONS[item];
            return (
              <SegmentedControlItem
                key={item}
                value={item}
                className="dock-switch-item"
                aria-label={PANEL_NAMES[item].short}
              >
                <ItemIcon />
                <span className="dock-switch-label" aria-hidden="true">
                  {PANEL_NAMES[item].short}
                </span>
              </SegmentedControlItem>
            );
          })}
        </SegmentedControl>
        {onFull ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Toggle
                  className={iconButton}
                  aria-label="Tela cheia"
                  pressed={full}
                  onPressedChange={(next) => onFull(next)}
                />
              }
            >
              {full ? <CollapseIcon /> : <ExpandIcon />}
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6} className="dock-tip">
              {full ? "Sair da tela cheia" : "Tela cheia"}
            </TooltipContent>
          </Tooltip>
        ) : null}
        {sheet ? (
          <DrawerClose className={iconButton} aria-label="Fechar">
            <CloseIcon />
          </DrawerClose>
        ) : (
          <Tooltip>
            <TooltipTrigger className={iconButton} aria-label="Fechar" onClick={onClose}>
              <CloseIcon />
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6} className="dock-tip">
              Fechar · Esc
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    </header>
  );
}
