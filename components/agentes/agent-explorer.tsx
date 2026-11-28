"use client";

import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import type { SwarmLevel } from "@/lib/swarm/types";
import {
  type AgentInfo,
  fileUrl,
  LINHA_METRO,
  LINHA_ONIBUS,
  type MetroSummary,
  ONIBUS,
  REGIONAL,
  ROTA,
  SOURCES,
  TREM,
} from "./data";
import { AgentIcon, type IconName } from "./icons";

type Mode = "onibus" | "metro";

/** The rail, top down: the four levels. The two lowest have a bus agent and a metro one. */
const RAIL: {
  level: SwarmLevel;
  kicker: string;
  name: string;
  agents: Record<Mode, AgentInfo>;
  modes: boolean;
}[] = [
  {
    level: "regional",
    kicker: "Nível 1",
    name: "Regional",
    agents: { onibus: REGIONAL, metro: REGIONAL },
    modes: false,
  },
  {
    level: "rota",
    kicker: "Nível 2",
    name: "Rota",
    agents: { onibus: ROTA, metro: ROTA },
    modes: false,
  },
  {
    level: "linha",
    kicker: "Nível 3",
    name: "Linha",
    agents: { onibus: LINHA_ONIBUS, metro: LINHA_METRO },
    modes: true,
  },
  {
    level: "veiculo",
    kicker: "Nível 4",
    name: "Veículo",
    agents: { onibus: ONIBUS, metro: TREM },
    modes: true,
  },
];

const MODES: { value: Mode; label: string; icon: IconName }[] = [
  { value: "onibus", label: "Ônibus", icon: "onibus" },
  { value: "metro", label: "Metrô", icon: "metro" },
];

/** Bus or metro, for the two levels that have both. The choice is kept from one level to the other. */
function ModeToggle({ mode, onMode }: { mode: Mode; onMode: (next: Mode) => void }) {
  const reduce = useReducedMotion();
  return (
    <Tabs value={mode} onValueChange={(next) => next !== null && onMode(next as Mode)}>
      <TabsList aria-label="Modo de transporte" className="tabs-list ag-modes">
        {MODES.map((item) => (
          <TabsTab key={item.value} value={item.value}>
            {mode === item.value ? (
              <motion.span
                layoutId="ag-mode-pill"
                className="tab-pill"
                transition={
                  reduce ? { duration: 0 } : { type: "spring", duration: 0.45, bounce: 0.18 }
                }
              />
            ) : null}
            <span className="tab-label ag-mode">
              <AgentIcon name={item.icon} />
              {item.label}
            </span>
          </TabsTab>
        ))}
      </TabsList>
    </Tabs>
  );
}

function External({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="ag-link">
      {children} <span aria-hidden="true">↗</span>
      <span className="sr-only"> (abre em nova aba)</span>
    </a>
  );
}

function Node({
  label,
  name,
  icon,
  level,
}: {
  label: string;
  name: string;
  icon: IconName;
  level?: SwarmLevel;
}) {
  return (
    <>
      <span className="ag-node-icon">
        <AgentIcon name={level ? "agente" : icon} />
      </span>
      <span className="ag-label">{label}</span>
      <span className="ag-node-name">{name}</span>
    </>
  );
}

/** What it does with the other levels: reads the one below, answers to the one above. */
function Flow({ agent }: { agent: AgentInfo }) {
  return (
    <ol className="ag-flow" aria-label="Caminho da informação">
      <li data-level={agent.belowLevel}>
        <Node label="Lê de" name={agent.below} icon={agent.belowIcon} level={agent.belowLevel} />
      </li>
      <li data-self="">
        <Node label="Agente" name={agent.name} icon={agent.id} level={agent.level} />
      </li>
      {agent.above && agent.aboveIcon ? (
        <li data-level={agent.aboveLevel}>
          <Node
            label="Entrega a"
            name={agent.above}
            icon={agent.aboveIcon}
            level={agent.aboveLevel}
          />
        </li>
      ) : null}
    </ol>
  );
}

function Detail({
  agent,
  metro,
  toggle,
}: {
  agent: AgentInfo;
  metro?: MetroSummary[];
  toggle?: React.ReactNode;
}) {
  return (
    <article className="ag-detail" data-level={agent.level} aria-labelledby={`agente-${agent.id}`}>
      <header className="ag-head">
        <span className="ag-avatar">
          <AgentIcon name="agente" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id={`agente-${agent.id}`} className="font-semibold text-xl tracking-tight">
              {agent.name}
            </h3>
            <span className="ag-badge">{agent.badge}</span>
            {agent.model ? (
              <code className="ag-badge" data-model="">
                {agent.model}
              </code>
            ) : null}
          </div>
          <p className="text-muted text-sm">{agent.question}</p>
        </div>
        {toggle}
      </header>

      <Flow agent={agent} />

      <div className="ag-pair">
        <section className="ag-block">
          <h4 className="ag-label">Responde</h4>
          <ul className="ag-chips">
            {agent.answers.map((answer) => (
              <li key={answer}>{answer}</li>
            ))}
          </ul>
        </section>
        {agent.tools.length ? (
          <section className="ag-block">
            <h4 className="ag-label">Ferramentas</h4>
            <dl className="ag-tools">
              {agent.tools.map(([name, meaning]) => (
                <div key={name}>
                  <dt>
                    <code>{name}</code>
                  </dt>
                  <dd>{meaning}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
      </div>

      <section className="ag-block" aria-labelledby={`dados-${agent.id}`}>
        <h4 id={`dados-${agent.id}`} className="ag-label">
          Dados que lê
        </h4>
        <dl className="ag-data">
          {metro ? (
            <div>
              <dt>As três linhas</dt>
              <dd>
                {metro.map((line) => (
                  <span key={line.name} className="ag-field" data-plain="">
                    {line.name.split(" · ")[0]} · {line.stations} estações · {line.headway}
                  </span>
                ))}
              </dd>
            </div>
          ) : null}
          {agent.data.map((group) => (
            <div key={group.title}>
              <dt>{group.title}</dt>
              <dd>
                {group.items.map(([name, meaning]) => (
                  <code key={name} className="ag-field" title={meaning}>
                    {name}
                  </code>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className="ag-foot">
        <ul className="ag-gates" aria-label="Travas em código">
          {agent.gates.map((gate) => (
            <li key={gate}>{gate}</li>
          ))}
        </ul>
        <p className="ag-files">
          {agent.files.map((file) => (
            <External key={file.path} href={fileUrl(file)}>
              {file.label}
            </External>
          ))}
        </p>
      </footer>
    </article>
  );
}

function Sources() {
  return (
    <ul className="ag-sources">
      {SOURCES.map((source) => (
        <li key={source.name}>
          <h4>{source.name}</h4>
          <p>{source.pulls}</p>
          <p className="ag-used">{source.usedBy}</p>
          <External href={source.url}>Abrir fonte</External>
        </li>
      ))}
    </ul>
  );
}

function RailTab({
  value,
  icon,
  kicker,
  name,
  short,
  level,
  selected,
}: {
  value: string;
  icon: IconName;
  kicker: string;
  name: string;
  short: string;
  level?: string;
  selected: boolean;
}) {
  const reduce = useReducedMotion();
  return (
    <TabsTab value={value} className="ag-rail-tab" data-level={level} aria-label={name}>
      {selected ? (
        <motion.span
          layoutId="ag-rail-pill"
          className="ag-rail-pill"
          transition={reduce ? { duration: 0 } : { type: "spring", duration: 0.45, bounce: 0.18 }}
        />
      ) : null}
      <span className="ag-rail-icon">
        <AgentIcon name={icon} />
      </span>
      <span className="ag-rail-text" aria-hidden="true">
        <span className="ag-label">{kicker}</span>
        <span className="ag-rail-name">{name}</span>
        <span className="ag-rail-short">{short}</span>
      </span>
    </TabsTab>
  );
}

export function AgentExplorer({ metro }: { metro: MetroSummary[] }) {
  const [value, setValue] = useState<string>("regional");
  const [mode, setMode] = useState<Mode>("onibus");
  return (
    <Tabs
      value={value}
      onValueChange={(next) => next !== null && setValue(String(next))}
      orientation="vertical"
      className="ag-explorer"
    >
      <TabsList aria-label="Níveis de agentes" className="ag-rail">
        {RAIL.map((item) => (
          <RailTab
            key={item.level}
            value={item.level}
            icon="agente"
            kicker={item.kicker}
            name={item.name}
            short={item.name}
            level={item.level}
            selected={value === item.level}
          />
        ))}
        <RailTab
          value="fontes"
          icon="fontes"
          kicker="Dados"
          name="Fontes"
          short="Fontes"
          selected={value === "fontes"}
        />
      </TabsList>
      <div className="ag-stage">
        {RAIL.map((item) => {
          const agent = item.agents[mode];
          return (
            <TabsPanel key={item.level} value={item.level} className="ag-scroll">
              <Detail
                key={agent.id}
                agent={agent}
                metro={agent === LINHA_METRO ? metro : undefined}
                toggle={item.modes ? <ModeToggle mode={mode} onMode={setMode} /> : undefined}
              />
            </TabsPanel>
          );
        })}
        <TabsPanel value="fontes" className="ag-scroll">
          <Sources />
        </TabsPanel>
      </div>
    </Tabs>
  );
}
