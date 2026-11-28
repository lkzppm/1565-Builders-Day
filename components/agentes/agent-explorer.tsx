"use client";

import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { PillTabs } from "@/components/ui/pill-tabs";
import { type AgentInfo, fileUrl, type MetroSummary, MODES, REGIONAL, ROTA, SOURCES } from "./data";
import { AgentIcon, type IconName } from "./icons";

/** The hierarchy, top down. */
const RAIL: { value: IconName; level: string; name: string }[] = [
  { value: "regional", level: "1 · Região", name: "Regional" },
  { value: "rota", level: "2 · Rota", name: "Rota" },
  { value: "transporte", level: "3 · Linha", name: "Linha de transporte" },
  { value: "fontes", level: "Dados", name: "Fontes que puxamos" },
];

function External({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="agent-link">
      {children} <span aria-hidden="true">↗</span>
      <span className="sr-only"> (abre em nova aba)</span>
    </a>
  );
}

function Block({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="agent-block">
      <h4>{title}</h4>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function Detail({ agent }: { agent: AgentInfo }) {
  return (
    <article className="agent-detail" aria-labelledby={`agente-${agent.id}`}>
      <header className="agent-head">
        <span className="agent-avatar">
          <AgentIcon name={agent.id} />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id={`agente-${agent.id}`} className="font-semibold text-xl tracking-tight">
              {agent.name}
            </h3>
            <span className="agent-badge">{agent.badge}</span>
            {agent.model ? <code className="agent-badge">{agent.model}</code> : null}
          </div>
          <p className="text-muted text-sm">{agent.question}</p>
        </div>
      </header>

      <div className="agent-grid">
        <Block title="De onde puxa" items={agent.sources} />
        <Block title="O que entrega" items={agent.answers} />
        <Block title="Proteções em código" items={agent.gates} />
        {agent.tools.length ? (
          <div className="agent-block">
            <h4>Ferramentas</h4>
            <ul>
              {agent.tools.map(([name, meaning]) => (
                <li key={name}>
                  <code>{name}</code>: {meaning}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {agent.data.map((group) => (
        <div key={group.title}>
          <h4 className="agent-sub">
            Dados · {group.title} <span className="text-muted">({group.items.length})</span>
          </h4>
          <dl className="agent-fields">
            {group.items.map(([name, meaning]) => (
              <div key={name}>
                <dt>
                  <code>{name}</code>
                </dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}

      <p className="flex flex-wrap gap-2">
        {agent.files.map((file) => (
          <External key={file.path} href={fileUrl(file)}>
            {file.label}
          </External>
        ))}
      </p>
    </article>
  );
}

function Transport({ metro }: { metro: MetroSummary[] }) {
  return (
    <PillTabs
      label="Modo de transporte"
      items={MODES.map((mode) => ({
        value: mode.value,
        label: (
          <span className="agent-mode">
            <AgentIcon name={mode.value === "metro" ? "metro" : "onibus"} />
            {mode.label}
          </span>
        ),
        content: (
          <div className="flex flex-col gap-4 pt-4">
            {mode.value === "metro" ? (
              <dl className="agent-fields">
                {metro.map((line) => (
                  <div key={line.name}>
                    <dt>{line.name}</dt>
                    <dd>
                      {line.stations} estações · intervalo de referência {line.headway}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {mode.agents.map((agent) => (
              <Detail key={agent.id} agent={agent} />
            ))}
          </div>
        ),
      }))}
    />
  );
}

function Sources() {
  return (
    <ul className="agent-grid">
      {SOURCES.map((source) => (
        <li key={source.name} className="agent-block">
          <h4>{source.name}</h4>
          <p>{source.pulls}</p>
          <p className="text-muted">Usado em: {source.usedBy}</p>
          <p>
            <External href={source.url}>Abrir fonte</External>
          </p>
        </li>
      ))}
    </ul>
  );
}

export function AgentExplorer({ metro }: { metro: MetroSummary[] }) {
  const [value, setValue] = useState<string>("regional");
  const reduce = useReducedMotion();
  return (
    <Tabs
      value={value}
      onValueChange={(next) => next !== null && setValue(String(next))}
      orientation="vertical"
      className="agent-explorer"
    >
      <TabsList aria-label="Hierarquia de agentes" className="agent-rail">
        {RAIL.map((item) => (
          <TabsTab key={item.value} value={item.value} className="agent-rail-tab">
            {value === item.value ? (
              <motion.span
                layoutId="agent-rail-pill"
                className="agent-rail-pill"
                transition={
                  reduce ? { duration: 0 } : { type: "spring", duration: 0.45, bounce: 0.18 }
                }
              />
            ) : null}
            <span className="agent-rail-icon">
              <AgentIcon name={item.value} />
            </span>
            <span className="agent-rail-text">
              <span className="agent-rail-level">{item.level}</span>
              <span>{item.name}</span>
            </span>
          </TabsTab>
        ))}
      </TabsList>
      <div className="agent-stage">
        <TabsPanel value="regional" className="agent-scroll">
          <Detail agent={REGIONAL} />
        </TabsPanel>
        <TabsPanel value="rota" className="agent-scroll">
          <Detail agent={ROTA} />
        </TabsPanel>
        <TabsPanel value="transporte" className="agent-scroll">
          <Transport metro={metro} />
        </TabsPanel>
        <TabsPanel value="fontes" className="agent-scroll">
          <Sources />
        </TabsPanel>
      </div>
    </Tabs>
  );
}
