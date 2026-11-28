"use client";

import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Textarea } from "@ui-sdk/react/textarea";
import { type Ref, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { type MapHighlight, PROPOSAL_TYPES, TOOL_LABELS, VERDICTS } from "@/lib/agent/events";
import { ROLES } from "@/lib/agent/roles";
import type { useAgent } from "./use-agent";

export type Agent = ReturnType<typeof useAgent>;
export type AgentProposal = Agent["proposals"][number];

const FULL_ANALYSIS =
  "Analise a cidade agora e me diga onde alocar ônibus reserva e agentes de trânsito.";
const SUGGESTIONS = ["Como está o BRT Transoeste agora?", "Onde a linha 474 está travada?"];

const PRIORITY = { alta: "Alta", media: "Média", baixa: "Baixa" };
/** "Parado" or "Trabalhando", and how many decisions it recorded, for the header and the pill. */
export function agentState(agent: Agent) {
  const count = agent.proposals.length;
  const decisions = count ? `${count} ${count === 1 ? "decisão" : "decisões"}` : null;
  if (agent.running) return { tone: "working", label: "Trabalhando", decisions } as const;
  return { tone: "idle", label: "Parado", decisions } as const;
}

/**
 * Everything inside the analyst's surface below its header: the conversation and the decisions
 * it recorded as two tabs, and the composer pinned under them. The floating window (analyst-window.tsx) and
 * the bottom sheet (analyst-sheet.tsx) give it a frame.
 */
export function AgentPanel({
  agent,
  onHighlights,
  composer,
}: {
  agent: Agent;
  onHighlights: (highlights: MapHighlight[]) => void;
  composer?: Ref<HTMLTextAreaElement>;
}) {
  const { turns, proposals, running, ask, stop } = agent;
  const [question, setQuestion] = useState("");
  const [tab, setTab] = useState<"conversa" | "decisoes">("conversa");
  const log = useRef<HTMLDivElement>(null);

  // Keep the newest step in view while the agent works.
  // biome-ignore lint/correctness/useExhaustiveDependencies: turns is the trigger, not an input.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [turns]);

  const submit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || running) return;
    setQuestion("");
    setTab("conversa");
    ask(trimmed);
  };

  return (
    <div className="agent-body">
      <Tabs
        className="agent-tabs"
        value={tab}
        onValueChange={(next) => setTab(next === "decisoes" ? "decisoes" : "conversa")}
      >
        <TabsList className="agent-tablist" aria-label="Seções do analista">
          <TabsIndicator className="agent-tab-indicator" />
          <TabsTab value="conversa">Conversa</TabsTab>
          <TabsTab value="decisoes">
            Decisões
            <span className="agent-count" data-empty={proposals.length === 0}>
              {proposals.length}
            </span>
          </TabsTab>
        </TabsList>

        <TabsPanel value="conversa" keepMounted className="agent-pane">
          <div className="agent-log" ref={log} aria-live="polite">
            {turns.length === 0 ? (
              <div className="agent-empty">
                <p className="agent-empty-title">O que está travando o Rio agora?</p>
                <p>
                  O analista lê o GPS de ônibus e BRT em tempo real, encontra onde a operação está
                  travando e decide onde colocar ônibus reserva e agentes de trânsito. Um segundo
                  agente, o revisor, refaz as consultas de cada decisão antes de ela ser registrada
                  aqui, com a evidência e o parecer, para você acompanhar.
                </p>
                <Button variant="glow" arrow onClick={() => submit(FULL_ANALYSIS)}>
                  Analisar a cidade agora
                </Button>
                <ul className="agent-suggestions" aria-label="Sugestões de pergunta">
                  {SUGGESTIONS.map((text) => (
                    <li key={text}>
                      <Button size="sm" variant="quiet" onClick={() => submit(text)}>
                        {text}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {turns.map((turn, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: turns are append-only.
              <article key={index} className="agent-turn">
                <p className="agent-question">{turn.question}</p>
                {turn.simulated ? (
                  <p className="agent-simulated">
                    Simulação: roteiro fixo sobre os dados ao vivo, sem chamadas ao modelo.
                  </p>
                ) : null}
                <ol className="agent-steps">
                  {turn.steps.map((step) => (
                    <li
                      key={step.id}
                      data-kind={step.kind}
                      data-agent={step.kind === "tool" ? step.agent : undefined}
                      data-verdict={step.kind === "review" ? step.revisao.parecer : undefined}
                      data-done={step.kind !== "tool" || !!step.summary}
                    >
                      {step.kind === "tool" ? (
                        <>
                          <span className="agent-tool-mark" aria-hidden="true" />
                          <span className="agent-tool">
                            {step.agent === "revisor" ? `${ROLES.revisor.label}: ` : ""}
                            {TOOL_LABELS[step.name] ?? step.name}
                            <span className="sr-only">
                              {step.summary ? ": feito" : ": rodando"}
                            </span>
                          </span>
                          {step.summary ? (
                            <span className="agent-result">{step.summary}</span>
                          ) : null}
                        </>
                      ) : step.kind === "review" ? (
                        <>
                          <span className="agent-tool">
                            {VERDICTS[step.revisao.parecer]}: {step.titulo}
                          </span>
                          <span className="agent-result">{step.revisao.justificativa}</span>
                        </>
                      ) : (
                        step.text
                      )}
                    </li>
                  ))}
                </ol>
                {turn.error ? (
                  <div className="agent-error" role="alert">
                    <p className="agent-error-title">O analista não conseguiu terminar</p>
                    <p>{turn.error}</p>
                  </div>
                ) : null}
              </article>
            ))}
            {running ? (
              <p className="agent-working">
                <span className="live-dot" aria-hidden="true" /> Trabalhando…
              </p>
            ) : null}
          </div>
        </TabsPanel>

        <TabsPanel value="decisoes" keepMounted className="agent-pane">
          <DecisionList agent={agent} onHighlights={onHighlights} />
        </TabsPanel>
      </Tabs>

      <form
        className="agent-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit(question);
        }}
      >
        <Field className="agent-field">
          <FieldLabel className="sr-only">Pergunte ao analista</FieldLabel>
          <Textarea
            ref={composer}
            rows={2}
            value={question}
            placeholder="Pergunte ao analista, ex.: onde a linha 474 está travada?"
            onChange={(event) => setQuestion(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit(question);
              }
            }}
          />
        </Field>
        <div className="agent-form-row">
          <p className="agent-hint" aria-hidden="true">
            <kbd>Enter</kbd> envia · <kbd>Shift</kbd> + <kbd>Enter</kbd> quebra a linha
          </p>
          {running ? (
            <Button type="button" size="sm" variant="ghost" onClick={stop}>
              Parar
            </Button>
          ) : null}
          <Button type="submit" size="sm" disabled={running || !question.trim()}>
            Perguntar
          </Button>
        </div>
      </form>
    </div>
  );
}

function DecisionList({
  agent,
  onHighlights,
}: {
  agent: Agent;
  onHighlights: (highlights: MapHighlight[]) => void;
}) {
  // Newest first: the operator audits what the analyst just did.
  const records = [...agent.proposals].reverse();
  if (records.length === 0) {
    return (
      <div className="agent-empty">
        <p className="agent-empty-title">Nenhuma decisão ainda</p>
        <p>
          Quando o analista decidir onde mover recursos e o revisor conferir a evidência, a decisão
          fica registrada aqui, com o parecer junto.
        </p>
      </div>
    );
  }
  return (
    <section className="agent-proposals" aria-label="Decisões revisadas">
      <ul>
        {records.map((record) => (
          <li key={record.id} className="proposal">
            <div className="proposal-meta">
              <span className="proposal-priority" data-priority={record.prioridade}>
                Prioridade {PRIORITY[record.prioridade].toLowerCase()}
              </span>
              <span>{PROPOSAL_TYPES[record.tipo]}</span>
            </div>
            <h4>{record.titulo}</h4>
            <p className="proposal-where">
              {record.local}
              {record.linhas.length ? (
                <span className="proposal-lines"> · linhas {record.linhas.join(", ")}</span>
              ) : null}
            </p>
            <p className="proposal-action">{record.acao}</p>
            <p className="proposal-evidence">
              <span>Evidência</span> {record.evidencia}
            </p>
            <p className="proposal-review" data-verdict={record.revisao.parecer}>
              <strong>{VERDICTS[record.revisao.parecer]}.</strong> {record.revisao.justificativa}
            </p>
            <div className="proposal-actions">
              <span className="proposal-decision">
                Registrada neste painel. O envio à operação é simulado.
              </span>
              {record.lng !== null && record.lat !== null ? (
                <Button
                  size="sm"
                  variant="quiet"
                  className="proposal-locate"
                  aria-label={`Ver no mapa: ${record.titulo}`}
                  onClick={() =>
                    onHighlights([
                      { lng: record.lng ?? 0, lat: record.lat ?? 0, label: record.local },
                    ])
                  }
                >
                  Ver no mapa
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
