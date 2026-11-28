"use client";

import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@ui-sdk/react/accordion";
import { enter } from "@/components/landing/glyphs";
import { Stage } from "@/components/landing/stage";
import { type AgentInfo, fileUrl, STATUS, TREE } from "./data";

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h4 className="agent-sub">{title}</h4>
      <ul className="agent-list">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function AgentCard({ agent }: { agent: AgentInfo }) {
  return (
    <Stage>
      <article className="card agent-card en en-rise" style={enter(0, { "--en-y": "14px" })}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="eyebrow">{agent.level}</span>
          <span className="agent-status" data-status={agent.status}>
            {STATUS[agent.status]}
          </span>
        </div>
        <h3 className="font-semibold text-xl tracking-tight">{agent.name}</h3>
        <p className="text-muted text-pretty">{agent.question}</p>
        <Accordion className="accordion" aria-label={`Detalhes do agente ${agent.name}`}>
          <AccordionItem value="detalhes">
            <AccordionHeader>
              <AccordionTrigger>O que ele sabe fazer</AccordionTrigger>
            </AccordionHeader>
            <AccordionPanel>
              <div className="accordion-body flex flex-col gap-4">
                <List title="Como investiga" items={agent.reads} />
                <List title="O que pode responder" items={agent.answers} />
                <List title="Travas em código" items={agent.gates} />
                {agent.model ? (
                  <p className="agent-model">
                    Modelo previsto: <code>{agent.model}</code>
                  </p>
                ) : null}
                {agent.note ? <p className="text-muted">{agent.note}</p> : null}
              </div>
            </AccordionPanel>
          </AccordionItem>
        </Accordion>
        <ul className="agent-files">
          {agent.files.map((file) => (
            <li key={file.path}>
              <a href={fileUrl(file)} target="_blank" rel="noreferrer" className="agent-file">
                {file.label} <span aria-hidden="true">↗</span>
                <span className="sr-only"> de {agent.name} no GitHub (abre em nova aba)</span>
              </a>
            </li>
          ))}
        </ul>
      </article>
    </Stage>
  );
}

function Branch({ agent }: { agent: AgentInfo }) {
  return (
    <li>
      <AgentCard agent={agent} />
      {agent.children ? (
        <ul className="agent-children" data-count={agent.children.length}>
          {agent.children.map((child) => (
            <Branch key={child.id} agent={child} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function AgentTree() {
  return (
    <ul className="agent-tree" aria-label="Árvore de agentes, da região ao veículo">
      <Branch agent={TREE} />
    </ul>
  );
}
